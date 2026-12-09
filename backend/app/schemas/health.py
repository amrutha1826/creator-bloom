"""Schemas for service health checks."""

from datetime import datetime
from typing import Dict

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Response payload returned by the backend health-check endpoint."""

    status: str
    service: str
    version: str
    environment: str
    timestamp: datetime
    integrations: Dict[str, str]
