from fastapi import APIRouter

from app.api.v1.admin import router as admin_router
from app.api.v1.auth import router as auth_router
from app.api.v1.batches import router as batches_router
from app.api.v1.health import router as health_router
from app.api.v1.student import router as student_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(batches_router)
api_router.include_router(student_router)
api_router.include_router(admin_router)
