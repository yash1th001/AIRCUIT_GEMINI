import os

# Prevent pymongo SRV DNS lookups against Atlas during offline unit test collection.
os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")
os.environ.setdefault("JWT_SECRET", "test-key-not-a-real-secret")
