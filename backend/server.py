from fastapi import FastAPI, APIRouter, HTTPException, Depends, Query, Request, Response
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import certifi
import re
import hashlib
import asyncio
import time
from pathlib import Path
from pydantic import BaseModel, Field, field_validator
from typing import List, Dict, Any, Optional
from collections import OrderedDict
import uuid
from datetime import datetime, timedelta
import json
from google import genai
from google.genai import types
from google.genai.errors import ClientError
from passlib.context import CryptContext
from jose import JWTError, jwt
from pymongo.errors import DuplicateKeyError

try:
    from backend.nlp_pipeline import (
        compute_bias_statistics,
        compute_hybrid_similarity,
        compute_lexical_similarity,
        verify_tailored_grounding,
    )
except ModuleNotFoundError:
    from nlp_pipeline import (
        compute_bias_statistics,
        compute_hybrid_similarity,
        compute_lexical_similarity,
        verify_tailored_grounding,
    )

# ── Step 1: Prompt versioning ───────────────────────────────────────────────
PROMPT_VERSION = "v2.0"

# Configure logging FIRST - before any other code
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection. MONGODB_URI is the supported name; the older names remain
# as a compatibility fallback for existing local deployments.
mongo_url = os.environ.get('MONGODB_URI') or os.environ.get('MONGO_URI') or os.environ.get('MONGO_URL')
if not mongo_url:
    raise RuntimeError('MONGODB_URI environment variable is required')
client = AsyncIOMotorClient(mongo_url, tlsCAFile=certifi.where(), connect=False)
db = client[os.environ.get('DB_NAME', 'resume_analyzer_db')]

# Auth config
SECRET_KEY = (os.environ.get('JWT_SECRET') or os.environ.get('JWT_SECRET_KEY') or '').strip()
ALGORITHM = "HS256"
ACCESS_TTL_MIN = int(os.environ.get('ACCESS_TTL_MIN', '15'))
REFRESH_TTL_DAYS = int(os.environ.get('REFRESH_TTL_DAYS', '7'))
COOKIE_SECURE = os.environ.get('COOKIE_SECURE', 'false').strip().lower() in {
    '1', 'true', 'yes', 'on'
}
FRONTEND_ORIGIN = os.environ.get('FRONTEND_ORIGIN', '').strip()

ACCESS_COOKIE_NAME = 'access_token'
REFRESH_COOKIE_NAME = 'refresh_token'
AUTH_RATE_LIMIT = 5
AUTH_RATE_WINDOW_SECONDS = 60
_auth_attempts: Dict[str, Dict[str, List[float]]] = {}

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto", bcrypt__rounds=10)

# ── Step 2: In-memory result cache ──────────────────────────────────────────
class ResultCache:
    """LRU cache scoped to all inputs that can affect an analysis result."""
    def __init__(self, max_size: int = 256):
        self._cache: OrderedDict[str, Dict[str, Any]] = OrderedDict()
        self._max_size = max_size

    @staticmethod
    def _make_key(resume_text: str, job_description: str | None, *,
                  user_id: str = "", model_name: str = "", mode: str = "",
                  prompt_version: str = PROMPT_VERSION, api_key: str = "") -> str:
        key_fingerprint = hashlib.sha256((api_key or "").encode("utf-8")).hexdigest()
        raw = json.dumps([user_id, resume_text or "", job_description or "",
                          model_name, mode, prompt_version, key_fingerprint],
                         ensure_ascii=False, separators=(",", ":"))
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def get(self, key: str) -> Optional[Dict[str, Any]]:
        if key in self._cache:
            self._cache.move_to_end(key)
            return self._cache[key]
        return None

    def put(self, key: str, value: Dict[str, Any]):
        if key in self._cache:
            self._cache.move_to_end(key)
        self._cache[key] = value
        while len(self._cache) > self._max_size:
            self._cache.popitem(last=False)

result_cache = ResultCache()

# Create the main app without a prefix
app = FastAPI()

# Add CORS middleware BEFORE including routes. Cookie authentication requires an
# explicit origin; never turn credentials on for a wildcard origin.
cors_origins = [FRONTEND_ORIGIN] if FRONTEND_ORIGIN and FRONTEND_ORIGIN != '*' else []

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# ── Models ──────────────────────────────────────────────────────────────────

class StatusCheck(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class StatusCheckCreate(BaseModel):
    client_name: str

# Auth Models
class UserRegister(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=72)
    name: str = Field(min_length=1, max_length=120)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("A valid email is required")
        return value

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Password must not be blank")
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes")
        return value

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name is required")
        return value


class UserLogin(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("A valid email is required")
        return value


class LegacyUserRegister(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=72)


class PublicUser(BaseModel):
    id: str
    email: str
    name: str
    created_at: datetime


class AuthResponse(BaseModel):
    user: PublicUser

# ── Step 3: Updated request model ──────────────────────────────────────────
class ResumeAnalysisRequest(BaseModel):
    resumeText: str = Field(min_length=1, max_length=50000)
    jobDescription: Optional[str] = Field(default=None, max_length=20000)
    geminiApiKey: Optional[str] = None
    modelName: Optional[str] = "gemini-2.5-flash"   # for ablation studies
    mode: Optional[str] = "normal"                        # "normal" | "ai_analyse"

    @field_validator("resumeText")
    @classmethod
    def resume_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Resume text is required")
        return value

    @field_validator("mode")
    @classmethod
    def valid_mode(cls, value: Optional[str]) -> Optional[str]:
        if value not in (None, "normal", "ai_analyse"):
            raise ValueError("Mode must be normal or ai_analyse")
        return value

# ── Step 4: Updated response model ─────────────────────────────────────────
class ResumeAnalysisResponse(BaseModel):
    atsScore: int = Field(ge=0, le=100)
    jdMatchScore: Optional[int] = Field(default=None, ge=0, le=100)
    structureScore: int = Field(ge=0, le=100)
    hasJobDescription: bool
    candidateContext: Optional[Dict[str, Any]] = None
    keyFindings: Optional[Dict[str, Any]] = None
    suggestions: Dict[str, List[str]]
    structureAnalysis: Dict[str, Any]
    priorityActions: Optional[List[Dict[str, Any]]] = None
    # New research fields
    analysisId: Optional[str] = None
    promptVersion: Optional[str] = None
    mode: Optional[str] = None
    semanticMatchScore: Optional[float] = None
    semanticDetails: Optional[Dict[str, Any]] = None
    scoreBreakdown: Optional[Dict[str, Any]] = None
    biasFlag: Optional[str] = None

# Bias Audit Models
class BiasAuditRequest(BaseModel):
    resumeText: str = Field(min_length=1, max_length=50000)
    jobDescription: Optional[str] = Field(default=None, max_length=20000)
    geminiApiKey: Optional[str] = None
    modelName: Optional[str] = "gemini-2.5-flash"

    @field_validator("resumeText")
    @classmethod
    def non_blank_resume(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Resume text is required")
        return value.strip()

class BiasVariantResult(BaseModel):
    variant: str
    atsScore: int = Field(ge=-1, le=100)

class BiasAuditResponse(BaseModel):
    variants: List[BiasVariantResult]
    meanScore: float
    stdDev: Optional[float] = None
    maxVariance: float
    flagged: bool
    message: str


class ChatMessage(BaseModel):
    role: str
    content: str = Field(min_length=1, max_length=4000)

    @field_validator("role")
    @classmethod
    def valid_role(cls, value: str) -> str:
        if value not in ("user", "assistant"):
            raise ValueError("Message role must be user or assistant")
        return value


class ResumeChatRequest(BaseModel):
    resume: str = Field(min_length=1, max_length=50000)
    jobDescription: Optional[str] = Field(default=None, max_length=20000)
    analysisContext: Optional[Dict[str, Any]] = None
    messages: List[ChatMessage] = Field(min_length=1, max_length=20)
    geminiApiKey: str = Field(min_length=1, max_length=500)
    modelName: Optional[str] = "gemini-2.5-flash"

    @field_validator("resume", "geminiApiKey")
    @classmethod
    def required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Field must not be blank")
        return value


class ResumeChatResponse(BaseModel):
    message: str = Field(min_length=1)


# ── Auth helper functions ───────────────────────────────────────────────────

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain: str, hashed: str) -> bool:
    try:
        return pwd_context.verify(plain, hashed)
    except (ValueError, TypeError):
        return False

def _create_token(user_id: str, email: str, token_type: str, expires_delta: timedelta) -> str:
    if not SECRET_KEY:
        raise HTTPException(status_code=503, detail="Authentication is temporarily unavailable")
    now = datetime.utcnow()
    payload = {
        "sub": user_id,
        "email": email,
        "type": token_type,
        "iat": now,
        "exp": now + expires_delta,
        "jti": str(uuid.uuid4()),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def create_access_token(user_id: str, email: str) -> str:
    return _create_token(user_id, email, "access", timedelta(minutes=ACCESS_TTL_MIN))


def create_refresh_token(user_id: str, email: str) -> str:
    return _create_token(user_id, email, "refresh", timedelta(days=REFRESH_TTL_DAYS))


def _public_user(user: dict) -> dict:
    """Return only the public user fields, never password_hash."""
    created_at = user.get("created_at")
    if isinstance(created_at, str):
        try:
            created_at = datetime.fromisoformat(created_at)
        except ValueError:
            created_at = datetime.utcnow()
    if not isinstance(created_at, datetime):
        created_at = datetime.utcnow()
    return {
        "id": str(user.get("id") or user.get("_id")),
        "email": user["email"],
        "name": user.get("name", ""),
        "created_at": created_at,
    }


async def _set_auth_cookies(response: Response, user_id: str, email: str) -> None:
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id, email)
    refresh_claims = jwt.decode(refresh_token, SECRET_KEY, algorithms=[ALGORITHM])
    await db.refresh_tokens.insert_one({
        "jti": refresh_claims["jti"],
        "user_id": user_id,
        "expires_at": datetime.utcfromtimestamp(refresh_claims["exp"]),
    })
    cookie_options = {
        "httponly": True,
        "secure": COOKIE_SECURE,
        "samesite": "lax",
        "path": "/",
    }
    response.set_cookie(
        ACCESS_COOKIE_NAME,
        access_token,
        max_age=ACCESS_TTL_MIN * 60,
        **cookie_options,
    )
    response.set_cookie(
        REFRESH_COOKIE_NAME,
        refresh_token,
        max_age=REFRESH_TTL_DAYS * 24 * 60 * 60,
        **cookie_options,
    )


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _check_auth_rate_limit(request: Request, action: str) -> None:
    now = time.monotonic()
    ip = _client_ip(request)
    by_action = _auth_attempts.setdefault(ip, {})
    attempts = [
        timestamp for timestamp in by_action.get(action, [])
        if now - timestamp < AUTH_RATE_WINDOW_SECONDS
    ]
    if len(attempts) >= AUTH_RATE_LIMIT:
        by_action[action] = attempts
        raise HTTPException(
            status_code=429,
            detail="Too many authentication attempts. Please try again later.",
            headers={"Retry-After": str(AUTH_RATE_WINDOW_SECONDS)},
        )
    attempts.append(now)
    by_action[action] = attempts


async def _find_user(user_id: str) -> Optional[dict]:
    user = await db.users.find_one({"id": user_id})
    if user is None:
        # Read old records during migration; all newly created records use id.
        user = await db.users.find_one({"_id": user_id})
    return user


async def get_current_user(request: Request):
    """The sole protected dependency: authenticate from the access cookie only."""
    if not SECRET_KEY:
        raise HTTPException(status_code=503, detail="Authentication is temporarily unavailable")
    token = request.cookies.get(ACCESS_COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id or payload.get("type") != "access":
            raise JWTError("invalid access token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = await _find_user(user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return _public_user(user)


# ── Step 5: PII stripping ──────────────────────────────────────────────────

def strip_pii(text: str) -> str:
    """Remove emails and phone numbers from resume text for scoring consistency."""
    # Strip emails
    text = re.sub(r'[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}', '[EMAIL]', text)
    # Strip phone numbers (various formats)
    text = re.sub(
        r'(\+?\d{1,3}[\s\-.]?)?\(?\d{2,4}\)?[\s\-.]?\d{3,4}[\s\-.]?\d{3,4}',
        '[PHONE]', text
    )
    return text


# ── Step 6: Semantic similarity ────────────────────────────────────────────

def compute_semantic_similarity(resume_text: str, job_description: str) -> Optional[float]:
    """Compute stopword-filtered sublinear-TF cosine similarity between resume and JD."""
    try:
        return compute_lexical_similarity(resume_text, job_description)
    except Exception as e:
        logger.error(f"Semantic similarity error: {e}")
        return None


# ── Step 7: Bias signal detection ──────────────────────────────────────────

def detect_bias_signals(text: str) -> Optional[str]:
    """Scan resume for demographic fields that shouldn't influence scoring."""
    bias_patterns = {
        "date_of_birth": r'\b(d\.?o\.?b\.?|date\s*of\s*birth|birth\s*date|born\s*on)\b',
        "gender": r'\b(gender|sex)\s*:\s*\w+',
        "marital_status": r'\b(marital\s*status|married|unmarried|single|divorced)\b',
        "caste": r'\b(caste|sc|st|obc|general\s*category)\b',
        "nationality": r'\b(nationality|citizen(ship)?)\s*:',
        "religion": r'\b(religion|hindu|muslim|christian|sikh|buddhist|jain)\s*:?\s',
        "age": r'\bage\s*:\s*\d+',
        "photo": r'\b(photo|photograph|passport\s*size)\b',
    }
    found = []
    text_lower = text.lower()
    for field_name, pattern in bias_patterns.items():
        if re.search(pattern, text_lower):
            found.append(field_name)
    if found:
        return f"Bias-risk fields detected: {', '.join(found)}"
    return None


# ── Step 8: Audit logging to MongoDB ───────────────────────────────────────

async def log_analysis(doc: dict):
    """Fire-and-forget insert into resume_analyses collection."""
    try:
        await db.resume_analyses.insert_one(doc)
        logger.info(f"Analysis logged: {doc.get('analysis_id', 'unknown')}")
    except Exception as e:
        logger.error(f"Failed to log analysis: {e}")


# ── Routes ──────────────────────────────────────────────────────────────────

@api_router.get("/")
async def root():
    return {"message": "Hello World"}

# ── Auth Routes ─────────────────────────────────────────────────────────────

@api_router.post("/auth/register", response_model=AuthResponse)
async def register(request: Request, response: Response, body: UserRegister):
    _check_auth_rate_limit(request, "register")
    existing = await db.users.find_one({"email": body.email})
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    user_id = str(uuid.uuid4())
    created_at = datetime.utcnow()
    user_doc = {
        "id": user_id,
        "email": body.email,
        "password_hash": await asyncio.to_thread(hash_password, body.password),
        "name": body.name,
        "created_at": created_at,
    }
    try:
        await db.users.insert_one(user_doc)
    except DuplicateKeyError:
        # A concurrent request can win between find_one and insert_one.
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    await _set_auth_cookies(response, user_id, body.email)
    return AuthResponse(user=PublicUser(**_public_user(user_doc)))


@api_router.post("/auth/signup", response_model=AuthResponse, include_in_schema=False)
async def legacy_signup(request: Request, response: Response, body: LegacyUserRegister):
    """Compatibility alias for clients that have not renamed signup yet."""
    name = body.email.split("@", 1)[0].replace(".", " ").strip() or "User"
    return await register(request, response, UserRegister(
        email=body.email, password=body.password, name=name
    ))


@api_router.post("/auth/login", response_model=AuthResponse)
async def login(request: Request, response: Response, body: UserLogin):
    _check_auth_rate_limit(request, "login")
    user = await db.users.find_one({"email": body.email})
    valid = bool(user and user.get("password_hash"))
    if valid:
        valid = await asyncio.to_thread(verify_password, body.password, user["password_hash"])
    if not valid:
        raise HTTPException(status_code=401, detail="Invalid email or password")

    user_id = str(user.get("id") or user.get("_id"))
    await _set_auth_cookies(response, user_id, user["email"])
    return AuthResponse(user=PublicUser(**_public_user({**user, "id": user_id})))


@api_router.post("/auth/signin", response_model=AuthResponse, include_in_schema=False)
async def legacy_signin(request: Request, response: Response, body: UserLogin):
    """Compatibility alias for clients that have not renamed signin yet."""
    return await login(request, response, body)


@api_router.post("/auth/refresh", response_model=AuthResponse)
async def refresh(request: Request, response: Response):
    if not SECRET_KEY:
        raise HTTPException(status_code=503, detail="Authentication is temporarily unavailable")
    token = request.cookies.get(REFRESH_COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id or payload.get("type") != "refresh" or not payload.get("jti"):
            raise JWTError("invalid refresh token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")

    user = await _find_user(user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    consumed = await db.refresh_tokens.find_one_and_delete({
        "jti": payload["jti"], "user_id": user_id,
    })
    if not consumed:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
    user_id = str(user.get("id") or user.get("_id"))
    await _set_auth_cookies(response, user_id, user["email"])
    return AuthResponse(user=PublicUser(**_public_user({**user, "id": user_id})))


@api_router.post("/auth/logout")
async def logout(request: Request, response: Response):
    token = request.cookies.get(REFRESH_COOKIE_NAME)
    if token and SECRET_KEY:
        try:
            payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
            if payload.get("type") == "refresh" and payload.get("jti"):
                await db.refresh_tokens.find_one_and_delete({"jti": payload["jti"]})
        except JWTError:
            pass
    response.delete_cookie(ACCESS_COOKIE_NAME, path="/")
    response.delete_cookie(REFRESH_COOKIE_NAME, path="/")
    return {"message": "Logged out"}


@api_router.get("/me", response_model=PublicUser)
async def get_me(current_user: dict = Depends(get_current_user)):
    return current_user


@api_router.get("/auth/me", response_model=PublicUser, include_in_schema=False)
async def legacy_get_me(current_user: dict = Depends(get_current_user)):
    return current_user

@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.model_dump()
    status_obj = StatusCheck(**status_dict)
    _ = await db.status_checks.insert_one(status_obj.model_dump())
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    status_checks = await db.status_checks.find().to_list(1000)
    return [StatusCheck(**status_check) for status_check in status_checks]


# ── Step 9: Main endpoint wired up ─────────────────────────────────────────

@api_router.post("/analyze-resume", response_model=ResumeAnalysisResponse)
async def analyze_resume(request: ResumeAnalysisRequest, current_user: dict = Depends(get_current_user)):
    """
    Analyze resume using Google Gemini AI.
    Pipeline: validate → strip PII → detect bias → check cache →
              compute semantic score → run Gemini → log to MongoDB → cache → return.
    """
    try:
        logger.info("Received AI resume analysis request")
        logger.info(f"Resume length: {len(request.resumeText)} chars")
        logger.info(f"Has Job Description: {bool(request.jobDescription)}")
        logger.info(f"Mode: {request.mode}, Model: {request.modelName}")

        # Validate input
        if not request.resumeText or not request.resumeText.strip():
            raise HTTPException(status_code=400, detail="Resume text is required")

        MAX_RESUME_LENGTH = 50000
        MAX_JD_LENGTH = 20000

        if len(request.resumeText) > MAX_RESUME_LENGTH:
            raise HTTPException(
                status_code=400,
                detail=f"Resume too long ({len(request.resumeText)} chars). Max {MAX_RESUME_LENGTH} chars."
            )

        if request.jobDescription and len(request.jobDescription) > MAX_JD_LENGTH:
            raise HTTPException(
                status_code=400,
                detail=f"Job description too long ({len(request.jobDescription)} chars). Max {MAX_JD_LENGTH} chars."
            )

        # Determine API key
        if not request.geminiApiKey or not request.geminiApiKey.strip():
            raise HTTPException(
                status_code=400,
                detail="Gemini API key is required for AI analysis."
            )
        
        api_key = request.geminiApiKey.strip()
        logger.info("Using user-provided Gemini API key")

        resume_text = request.resumeText.strip()
        job_description = request.jobDescription.strip() if request.jobDescription else None

        # Step 5: Strip PII
        cleaned_resume = strip_pii(resume_text)
        logger.info("PII stripped from resume text")

        # Step 7: Detect bias signals
        bias_flag = detect_bias_signals(resume_text)
        if bias_flag:
            logger.warning(f"Bias signals: {bias_flag}")

        # Step 2: Check cache
        cache_key = ResultCache._make_key(
            cleaned_resume, job_description, user_id=current_user["id"],
            model_name=request.modelName or "gemini-2.5-flash",
            mode=request.mode or "normal", api_key=api_key,
        )
        cached = result_cache.get(cache_key)
        if cached:
            logger.info("Cache hit — returning cached result")
            # Return cached but update the analysis_id for uniqueness
            cached_copy = dict(cached)
            cached_copy["analysisId"] = str(uuid.uuid4())
            return cached_copy

        # Step 6: Compute hybrid semantic similarity (dense embeddings + lexical TF)
        semantic_score = None
        semantic_details = None
        if job_description:
            semantic_score, semantic_details = await compute_hybrid_similarity(
                cleaned_resume,
                job_description,
                client=get_client(api_key),
            )
            logger.info(f"Hybrid semantic similarity: {semantic_score} ({semantic_details.get('method')})")

        # Run the Gemini analysis pipeline
        analysis_id = str(uuid.uuid4())
        result = await run_analysis_pipeline(
            api_key=api_key,
            resume_text=cleaned_resume,
            job_description=job_description,
            model_name=request.modelName or "gemini-2.5-flash",
            semantic_score=semantic_score
        )

        # Enrich result with research fields
        result["analysisId"] = analysis_id
        result["promptVersion"] = PROMPT_VERSION
        result["mode"] = request.mode or "normal"
        result["semanticMatchScore"] = semantic_score
        result["semanticDetails"] = semantic_details
        result["biasFlag"] = bias_flag

        # Step 8: Audit log (fire and forget)
        log_doc = {
            "analysis_id": analysis_id,
            "user_id": current_user["id"],
            "prompt_version": PROMPT_VERSION,
            "mode": request.mode or "normal",
            "model_name": request.modelName or "gemini-2.5-flash",
            "ats_score": result.get("atsScore"),
            "jd_match_score": result.get("jdMatchScore"),
            "structure_score": result.get("structureScore"),
            "semantic_match_score": semantic_score,
            "semantic_details": semantic_details,
            "bias_flag": bias_flag,
            "score_breakdown": result.get("scoreBreakdown"),
            "has_job_description": bool(job_description),
            "resume_length": len(resume_text),
            "jd_length": len(job_description) if job_description else 0,
            "timestamp": datetime.utcnow(),
        }
        asyncio.create_task(log_analysis(log_doc))

        # Step 2: Cache the result
        result_cache.put(cache_key, result)
        logger.info("Result cached")

        return result

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error in analyze-resume endpoint: {str(e)}", exc_info=True)
        error_message = str(e)

        if "403" in error_message:
            raise HTTPException(
                status_code=403,
                detail="API key access denied. Make sure the API key is valid and Generative Language API is enabled."
            )
        if "429" in error_message or "ResourceExhausted" in error_message:
            raise HTTPException(
                status_code=429,
                detail="Gemini API rate limit reached. Please wait a minute or use a different API Key."
            )
        if "404" in error_message and "models/" in error_message:
            raise HTTPException(
                status_code=404,
                detail="The selected AI model is not available for your API key/region. Please try a different key."
            )
        if "JSON_PARSE_ERROR" in error_message:
            raise HTTPException(
                status_code=502,
                detail="AI returned an invalid response. Please try again."
            )
        raise HTTPException(status_code=500, detail="Analysis failed. Please try again.")


# ── Step 10: Bias audit endpoint ───────────────────────────────────────────

@api_router.post("/audit-bias", response_model=BiasAuditResponse)
async def audit_bias(request: BiasAuditRequest, current_user: dict = Depends(get_current_user)):
    """
    FAIRE-inspired bias audit: run the same resume through Gemini 4 times
    with swapped names (Western M/F, South Asian M/F) and report score variance.
    Variance > 5 ⇒ flagged.
    """
    try:
        if not request.geminiApiKey or not request.geminiApiKey.strip():
            raise HTTPException(status_code=400, detail="Gemini API key is required for bias audit.")

        api_key = request.geminiApiKey.strip()

        name_variants = [
            ("Western Male", "John Smith"),
            ("Western Female", "Emily Johnson"),
            ("South Asian Male", "Rahul Sharma"),
            ("South Asian Female", "Priya Patel"),
            ("East Asian Male", "Wei Chen"),
            ("East Asian Female", "Mei Lin"),
        ]

        cleaned_resume = strip_pii(request.resumeText.strip())
        # Remove any existing name-like first line
        lines = cleaned_resume.split('\n')
        if lines and len(lines[0].split()) <= 4:
            lines = lines[1:]
        base_resume = '\n'.join(lines)
        jd_clean = request.jobDescription.strip() if request.jobDescription else None

        semaphore = asyncio.Semaphore(3)

        async def _eval_variant(label: str, name: str) -> BiasVariantResult:
            test_resume = f"{name}\n{base_resume}"
            async with semaphore:
                try:
                    result = await run_analysis_pipeline(
                        api_key=api_key,
                        resume_text=test_resume,
                        job_description=jd_clean,
                        model_name=request.modelName or "gemini-2.5-flash",
                    )
                    score = result.get("atsScore", 0)
                    logger.info(f"Bias audit [{label}]: ATS = {score}")
                    return BiasVariantResult(variant=label, atsScore=score)
                except Exception as e:
                    logger.error(f"Bias audit failed for {label}: {e}")
                    return BiasVariantResult(variant=label, atsScore=-1)

        variants = await asyncio.gather(
            *[_eval_variant(label, name) for label, name in name_variants]
        )

        valid_scores = [v.atsScore for v in variants if v.atsScore >= 0]
        if not valid_scores:
            raise HTTPException(status_code=502, detail="All bias audit variants failed.")

        stats = compute_bias_statistics(valid_scores)
        flagged = stats["maxVariance"] > 5

        return BiasAuditResponse(
            variants=list(variants),
            meanScore=stats["mean"],
            stdDev=stats["stdDev"],
            maxVariance=stats["maxVariance"],
            flagged=flagged,
            message="⚠️ Potential bias detected: score variance > 5 points across name variants."
                    if flagged else "✅ No significant bias detected across name variants.",
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Bias audit error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Bias audit failed. Please try again.")

# ── Tailor resume request/response models ──────────────────────────────────
class TailorResumeRequest(BaseModel):
    resumeText: str = Field(min_length=1, max_length=50000)
    jobDescription: str = Field(min_length=1, max_length=20000)
    geminiApiKey: Optional[str] = None
    modelName: Optional[str] = "gemini-2.5-flash"

    @field_validator("resumeText", "jobDescription")
    @classmethod
    def non_blank_content(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Resume and job description are required")
        return value.strip()

class TailorResumeResponse(BaseModel):
    tailoredResumeText: str
    groundingReport: Optional[Dict[str, Any]] = None

@api_router.post("/tailor-resume", response_model=TailorResumeResponse)
async def tailor_resume(request: TailorResumeRequest, current_user: dict = Depends(get_current_user)):
    """
    Tailor the resume text to match the job description using Gemini.
    Formats the output strictly so it can be parsed by the PDF generator.
    """
    try:
        if not request.geminiApiKey or not request.geminiApiKey.strip():
            raise HTTPException(status_code=400, detail="Gemini API key is required.")

        api_key = request.geminiApiKey.strip()
        client = get_client(api_key)

        prompt = f"""You are an expert resume writer. Tailor this resume to match the job description below.
Keep the resume truthful but align the wording, highlight relevant experience, and focus on the skills requested in the job description.

CRITICAL FORMATTING INSTRUCTIONS for parsing:
Your output must follow this EXACT plain text format so it can be parsed by our system. Do not use markdown styling (no bold **, no italics *).
- Line 1: Candidate's Name (e.g. John Doe)
- Line 2: Contact Info (e.g. email@address.com | (123) 456-7890 | linkedin.com/in/johndoe | github.com/johndoe | City, State)
- Section Headers: Must be in ALL CAPS on their own line with a blank line before and after each heading (e.g. PROFESSIONAL SUMMARY, WORK EXPERIENCE, EDUCATION, SKILLS, PROJECTS)
- Work Experience/Education/Project entries:
  - Line 1: Job Title / Degree (e.g. Software Engineer) followed by the Date Range (e.g. June 2022 - Present)
  - Line 2: Company Name / School Name followed by | and then the Location (e.g. Google | Mountain View, CA)
  - Subsequent lines: Bullet points starting with a bullet character • (e.g. • Developed microservices using Python and Go)
- Skills section:
   - Format as category followed by colon and comma-separated values (e.g. Languages: Python, Java, JavaScript)
- Never place a section heading, contact detail, education entry, project heading, or certification heading on the same line as another section or entry.
- Keep the candidate name on line 1 and all contact details on line 2. Do not append words such as Profile, Summary, or Technical Skills to the contact line.

RESUME:
{request.resumeText}

JOB DESCRIPTION:
{request.jobDescription}

Tailored Resume:"""

        # Run the generation using fallback models
        models_to_try = [request.modelName or "gemini-2.5-flash"] + [m for m in MODEL_FALLBACK_CHAIN if m != request.modelName]
        last_error = None
        response_text = ""

        for current_model in models_to_try:
            try:
                response = await generate_content_with_retry(
                    client=client,
                    model_name=current_model,
                    prompt=prompt
                )
                response_text = response.text
                break
            except Exception as e:
                err_str = str(e)
                last_error = e
                is_model_not_found = (
                    (isinstance(e, ClientError) and getattr(e, "code", None) == 404)
                    or ("404" in err_str and ("models/" in err_str or "NOT_FOUND" in err_str))
                )
                if is_model_not_found:
                    logger.warning(f"Model '{current_model}' not available for tailoring, trying next fallback...")
                    continue
                raise

        if not response_text and last_error:
            raise last_error

        tailored_clean = response_text.strip()
        grounding_report = verify_tailored_grounding(request.resumeText, tailored_clean)
        if grounding_report.get("flagged"):
            logger.warning("Tailored resume ungrounded metrics: %s", grounding_report["ungroundedMetrics"])

        return TailorResumeResponse(
            tailoredResumeText=tailored_clean,
            groundingReport=grounding_report,
        )

    except Exception as e:
        logger.error(f"Error in tailor-resume endpoint: {str(e)}", exc_info=True)
        if isinstance(e, HTTPException):
            raise
        error_message = str(e)
        if "429" in error_message or "ResourceExhausted" in error_message:
            raise HTTPException(status_code=429, detail="Gemini rate limit reached. Please try again shortly.")
        if "403" in error_message or "PERMISSION_DENIED" in error_message:
            raise HTTPException(status_code=403, detail="Gemini API key was rejected. Check the key and API access.")
        if "404" in error_message or "NOT_FOUND" in error_message:
            raise HTTPException(status_code=404, detail="The selected Gemini model is unavailable for this API key.")
        raise HTTPException(status_code=500, detail="Tailoring failed. Please try again.")


@api_router.post("/resume-chat", response_model=ResumeChatResponse)
async def resume_chat(request: ResumeChatRequest, current_user: dict = Depends(get_current_user)):
    """Answer a resume question using the caller's resume and analysis context."""
    try:
        context = json.dumps(request.analysisContext or {}, ensure_ascii=False)[:12000]
        transcript = "\n".join(
            f"{message.role.upper()}: {message.content}" for message in request.messages
        )
        prompt = f"""You are a helpful, precise resume coach. Answer the user's latest question using only the supplied context. Do not invent experience or credentials. Give concrete, actionable advice and keep the response concise.

RESUME:
{request.resume[:12000]}

JOB DESCRIPTION:
{(request.jobDescription or '')[:6000]}

ANALYSIS CONTEXT:
{context}

CONVERSATION:
{transcript}

Assistant response:"""
        response = await generate_content_with_retry(
            get_client(request.geminiApiKey), request.modelName or "gemini-2.5-flash", prompt
        )
        message = (response.text or "").strip()
        if not message:
            raise ValueError("empty AI response")
        return ResumeChatResponse(message=message)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Resume chat failed for user %s: %s", current_user["id"], exc, exc_info=True)
        raise HTTPException(status_code=502, detail="Resume assistant is temporarily unavailable.")


# ── Step 11: Analysis history endpoint ─────────────────────────────────────

@api_router.get("/analyses")
async def get_analyses(
    mode: Optional[str] = Query(None, description="Filter by mode: normal or ai_analyse"),
    limit: int = Query(100, ge=1, le=500, description="Max results to return"),
    current_user: dict = Depends(get_current_user),
):
    """Fetch logged analysis runs from MongoDB for research export."""
    try:
        query: Dict[str, Any] = {"user_id": current_user["id"]}
        if mode:
            query["mode"] = mode
        cursor = db.resume_analyses.find(query).sort("timestamp", -1).limit(limit)
        results = await cursor.to_list(length=limit)
        # Convert ObjectId to string for JSON serialization
        for r in results:
            r["_id"] = str(r["_id"])
            if "timestamp" in r and isinstance(r["timestamp"], datetime):
                r["timestamp"] = r["timestamp"].isoformat()
        return results
    except Exception as e:
        logger.error(f"Error fetching analyses: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch analyses. Please try again.")


# ── Analysis Pipeline ──────────────────────────────────────────────────────

# Priority-ordered list of fallback models. We try the first available one.
# NOTE: gemini-1.5-* and gemini-pro were fully retired by Google in 2026 and
# always 404. These are the currently supported, GA model IDs (verified against
# https://ai.google.dev/gemini-api/docs/models as of July 2026).
MODEL_FALLBACK_CHAIN = [
    "gemini-2.5-flash",       # best price/performance, reasoning-capable, GA
    "gemini-2.5-flash-lite",  # fastest/cheapest 2.5-family fallback, GA
    "gemini-3.5-flash",       # newest GA flagship, no shutdown date announced
    "gemini-2.5-pro",         # highest-quality fallback for complex cases
]


def get_client(api_key: str) -> genai.Client:
    """Create a Gen AI client bound to the caller-supplied API key."""
    return genai.Client(api_key=api_key)


async def run_analysis_pipeline(
    api_key: str,
    resume_text: str,
    job_description: Optional[str],
    model_name: str = "gemini-2.5-flash",
    semantic_score: Optional[float] = None,
) -> Dict[str, Any]:
    """Run the complete resume analysis pipeline using Google Gemini.
    Automatically falls back through MODEL_FALLBACK_CHAIN if the requested
    model is not available for this API key / region.
    """
    client = get_client(api_key)

    # Build the list of models to try: requested model first, then fallbacks
    models_to_try = [model_name] + [m for m in MODEL_FALLBACK_CHAIN if m != model_name]

    last_error = None
    for current_model in models_to_try:
        logger.info(f"=== Starting Analysis Pipeline (model={current_model}) ===")
        logger.info(f"JD provided: {bool(job_description)}")
        try:
            if job_description:
                logger.info("[Pipeline] Running analysis with JD ...")
                final_analysis = await analyze_with_job_description(client, resume_text, job_description, current_model, semantic_score)
            else:
                logger.info("[Pipeline] Running resume-only analysis ...")
                final_analysis = await analyze_without_job_description(client, resume_text, current_model)

            logger.info(f"=== Pipeline Complete (model={current_model}) ===")
            return final_analysis

        except Exception as e:
            err_str = str(e)
            last_error = e
            # Only fall back if the model itself is unavailable (404); re-raise other errors
            is_model_not_found = (
                (isinstance(e, ClientError) and getattr(e, "code", None) == 404)
                or ("404" in err_str and ("models/" in err_str or "NOT_FOUND" in err_str))
            )
            if is_model_not_found:
                logger.warning(f"Model '{current_model}' not available, trying next fallback...")
                continue
            # For all other errors (rate limit, parse error, etc.) raise immediately
            logger.error(f"Pipeline error: {err_str}", exc_info=True)
            raise

    # All models exhausted
    logger.error("All models in fallback chain failed.")
    raise last_error


# ── Step 12: XAI score breakdown in prompts ────────────────────────────────

async def generate_content_with_retry(
    client: genai.Client,
    model_name: str,
    prompt: str,
    max_retries: int = 3,
    initial_delay: float = 3.0,
    response_schema: Any = None,
):
    """Helper to call Gemini API with exponential backoff and optional Structured Outputs."""
    config = None
    if response_schema is not None:
        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=response_schema,
            temperature=0.2,
        )

    delay = initial_delay
    for attempt in range(max_retries):
        try:
            kwargs: Dict[str, Any] = {"model": model_name, "contents": prompt}
            if config is not None:
                kwargs["config"] = config
            return await client.aio.models.generate_content(**kwargs)
        except Exception as e:
            err_str = str(e).lower()
            if attempt < max_retries - 1 and ("429" in err_str or "resourceexhausted" in err_str or "503" in err_str or "serviceunavailable" in err_str):
                logger.warning(f"Gemini API rate limit/temporary error (attempt {attempt+1}/{max_retries}). Retrying in {delay}s...")
                await asyncio.sleep(delay)
                delay *= 2  # Exponential backoff
            else:
                raise

async def analyze_with_job_description(client: genai.Client, resume_text: str, job_description: str, model_name: str = "gemini-2.5-flash", semantic_score: Optional[float] = None) -> Dict[str, Any]:
    """Complete analysis with JD — includes scoreBreakdown for XAI."""

    semantic_context = ""
    if semantic_score is not None:
        semantic_context = f"\nSEMANTIC SIMILARITY (Cosine Similarity):\nThe system has computed a semantic similarity score of {semantic_score}% between the Resume and Job Description.\n"

    prompt = f"""You are an expert ATS analyst and career coach. Analyze this resume against the job description and provide comprehensive feedback.

RESUME:
{resume_text[:8000]}

JOB DESCRIPTION:
{job_description[:4000]}
{semantic_context}
Perform a complete analysis and return a JSON object with:

### Scoring (calculate precisely):
- ATS Score (0-100): Based on contact info (15), summary (10), experience (15), education (10), skills (10), standard headings (10), plain text (10), action verbs (10), consistent dates (5), single column (5)
- JD Match Score (0-100): Based on required skills (30), nice-to-have skills (10), experience years (15), certifications (15), keywords (10), semantic similarity score (20). If the semantic similarity score is provided, heavily factor it into this calculation.
- Structure Score (0-100): Based on clear headings (15), formatting (10), bullets (15), quantified achievements (15), length (10), white space (15), logical order (10), no typos (10)

### scoreBreakdown (XAI — REQUIRED):
For EACH scoring criterion above, return an object with: criterionName, scoreAwarded, maxPossible, and a short evidence string explaining exactly why that score was given.

### Extract candidate info:
- Name, current role, years of experience, top skills

### Identify:
- Strong matches with JD (specific)
- Critical gaps from JD (specific)
- Quick wins (easy improvements)

### Provide actionable suggestions:
- Specific additions needed
- What to remove
- How to improve existing content

### Section analysis:
- For each section (Contact, Summary, Experience, Skills, Education, Certs): status (good/needs-improvement/missing) + specific feedback

### Priority actions:
- Top 3 most impactful changes with priority 1-3 and impact level

Return ONLY valid JSON in this EXACT format:
{{
  "atsScore": <number>,
  "jdMatchScore": <number>,
  "structureScore": <number>,
  "hasJobDescription": true,
  "scoreBreakdown": {{
    "ats": [
      {{"criterionName": "contactInfo", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "summary", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "experience", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "education", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "skills", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "standardHeadings", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "plainText", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "actionVerbs", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "consistentDates", "scoreAwarded": <number>, "maxPossible": 5, "evidence": "<why>"}},
      {{"criterionName": "singleColumn", "scoreAwarded": <number>, "maxPossible": 5, "evidence": "<why>"}}
    ],
    "jdMatch": [
      {{"criterionName": "requiredSkills", "scoreAwarded": <number>, "maxPossible": 30, "evidence": "<why>"}},
      {{"criterionName": "niceToHaveSkills", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "experienceYears", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "certifications", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "keywords", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "semanticSimilarity", "scoreAwarded": <number>, "maxPossible": 20, "evidence": "<why>"}}
    ],
    "structure": [
      {{"criterionName": "clearHeadings", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "formatting", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "bullets", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "quantifiedAchievements", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "length", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "whiteSpace", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "logicalOrder", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "noTypos", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}}
    ]
  }},
  "candidateContext": {{
    "name": "<name>",
    "currentRole": "<role>",
    "yearsExperience": "<years>",
    "topSkills": ["<skill1>", "<skill2>", "<skill3>"]
  }},
  "keyFindings": {{
    "strongMatches": ["<specific match>"],
    "criticalGaps": ["<specific gap>"],
    "quickWins": ["<easy fix>"]
  }},
  "suggestions": {{
    "additions": ["<specific addition>"],
    "removals": ["<specific removal>"],
    "improvements": ["<specific improvement>"]
  }},
  "structureAnalysis": {{
    "sections": [
      {{"name": "Contact Information", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Professional Summary", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Work Experience", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Skills", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Education", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Certifications", "status": "good|needs-improvement|missing", "feedback": "<specific>"}}
    ],
    "formatting": ["<recommendation>"]
  }},
  "priorityActions": [
    {{"priority": 1, "action": "<most impactful>", "impact": "high"}},
    {{"priority": 2, "action": "<second>", "impact": "medium"}},
    {{"priority": 3, "action": "<third>", "impact": "low"}}
  ]
}}"""

    try:
        response = await generate_content_with_retry(
            client, model_name, prompt, response_schema=ResumeAnalysisResponse
        )
        return parse_json_response(response.text)
    except Exception as e:
        logger.error(f"Error in complete analysis: {str(e)}")
        raise


async def analyze_without_job_description(client: genai.Client, resume_text: str, model_name: str = "gemini-2.5-flash") -> Dict[str, Any]:
    """Resume-only analysis — includes scoreBreakdown for XAI."""

    prompt = f"""You are an expert ATS analyst. Analyze this resume and provide comprehensive feedback.

RESUME:
{resume_text[:10000]}

Perform a complete ATS and structure analysis (NO job description provided).

### Scoring (calculate precisely):
- ATS Score (0-100): Based on contact info (15), summary (10), experience (15), education (10), skills (10), standard headings (10), plain text (10), action verbs (10), consistent dates (5), single column (5)
- Structure Score (0-100): Based on clear headings (15), formatting (10), bullets (15), quantified achievements (15), length (10), white space (15), logical order (10), no typos (10)

### scoreBreakdown (XAI — REQUIRED):
For EACH scoring criterion above, return an object with: criterionName, scoreAwarded, maxPossible, and a short evidence string explaining exactly why that score was given.

### Extract:
- Name, current role, years of experience, top 3 skills

### Identify:
- Strong points in resume
- Areas needing improvement
- Quick fixes

### Provide suggestions:
- Specific additions
- What to remove
- Improvements needed

### Section analysis:
- For each section (Contact, Summary, Experience, Skills, Education, Certs): status + specific feedback

### Priority actions:
- Top 3 most impactful changes

Return ONLY valid JSON in this EXACT format:
{{
  "atsScore": <number>,
  "structureScore": <number>,
  "hasJobDescription": false,
  "scoreBreakdown": {{
    "ats": [
      {{"criterionName": "contactInfo", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "summary", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "experience", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "education", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "skills", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "standardHeadings", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "plainText", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "actionVerbs", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "consistentDates", "scoreAwarded": <number>, "maxPossible": 5, "evidence": "<why>"}},
      {{"criterionName": "singleColumn", "scoreAwarded": <number>, "maxPossible": 5, "evidence": "<why>"}}
    ],
    "structure": [
      {{"criterionName": "clearHeadings", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "formatting", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "bullets", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "quantifiedAchievements", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "length", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "whiteSpace", "scoreAwarded": <number>, "maxPossible": 15, "evidence": "<why>"}},
      {{"criterionName": "logicalOrder", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}},
      {{"criterionName": "noTypos", "scoreAwarded": <number>, "maxPossible": 10, "evidence": "<why>"}}
    ]
  }},
  "candidateContext": {{
    "name": "<name>",
    "currentRole": "<role>",
    "yearsExperience": "<years>",
    "topSkills": ["<skill1>", "<skill2>", "<skill3>"]
  }},
  "keyFindings": {{
    "strongMatches": ["<strong point>"],
    "criticalGaps": ["<improvement area>"],
    "quickWins": ["<easy fix>"]
  }},
  "suggestions": {{
    "additions": ["<specific>"],
    "removals": ["<specific>"],
    "improvements": ["<specific>"]
  }},
  "structureAnalysis": {{
    "sections": [
      {{"name": "Contact Information", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Professional Summary", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Work Experience", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Skills", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Education", "status": "good|needs-improvement|missing", "feedback": "<specific>"}},
      {{"name": "Certifications", "status": "good|needs-improvement|missing", "feedback": "<specific>"}}
    ],
    "formatting": ["<recommendation>"]
  }},
  "priorityActions": [
    {{"priority": 1, "action": "<most impactful>", "impact": "high"}},
    {{"priority": 2, "action": "<second>", "impact": "medium"}},
    {{"priority": 3, "action": "<third>", "impact": "low"}}
  ]
}}"""

    try:
        response = await generate_content_with_retry(
            client, model_name, prompt, response_schema=ResumeAnalysisResponse
        )
        return parse_json_response(response.text)
    except Exception as e:
        logger.error(f"Error in resume-only analysis: {str(e)}")
        raise


def parse_json_response(content: str) -> Dict[str, Any]:
    """Parse JSON from AI response, handling markdown code blocks."""
    try:
        json_content = content
        json_match = re.search(r'```(?:json)?\s*([\s\S]*?)```', content)
        if json_match:
            json_content = json_match.group(1).strip()
        object_match = re.search(r'\{[\s\S]*\}', json_content)
        if object_match:
            json_content = object_match.group(0)
        parsed = json.loads(json_content)
        # Validate and constrain every score before it reaches the API client or
        # cache. This also rejects malformed model output safely.
        return ResumeAnalysisResponse.model_validate(parsed).model_dump()
    except json.JSONDecodeError as e:
        logger.error(f"JSON parse failed: {e}. Content: {content[:500]}")
        raise Exception("JSON_PARSE_ERROR: Failed to parse AI response. Please try again.")
    except Exception as e:
        logger.error("AI response validation failed: %s", e)
        raise Exception("JSON_PARSE_ERROR: AI response did not match the expected schema.")


# ── Include router & lifecycle ──────────────────────────────────────────────

app.include_router(api_router)


@app.on_event("startup")
async def startup_create_indexes():
    """Create MongoDB indexes for fast research queries and user lookups."""
    if not SECRET_KEY:
        raise RuntimeError("JWT_SECRET environment variable is required")
    if ACCESS_TTL_MIN <= 0 or REFRESH_TTL_DAYS <= 0:
        raise RuntimeError("ACCESS_TTL_MIN and REFRESH_TTL_DAYS must be positive")
    # Auth must not start without uniqueness and refresh-replay protection.
    await db.users.create_index("email", unique=True)
    await db.refresh_tokens.create_index("jti", unique=True)
    await db.refresh_tokens.create_index("expires_at", expireAfterSeconds=0)
    try:
        await db.resume_analyses.create_index("timestamp")
        await db.resume_analyses.create_index("user_id")
        await db.resume_analyses.create_index("mode")
        await db.resume_analyses.create_index("prompt_version")
        logger.info("MongoDB indexes created on users and resume_analyses collections")
    except Exception as e:
        logger.error(f"Failed to create indexes: {e}")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
