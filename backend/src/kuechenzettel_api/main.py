from typing import Annotated

from fastapi import Depends, FastAPI
from pydantic import BaseModel

from kuechenzettel_api import __doc__ as description
from kuechenzettel_api.settings import Settings, get_settings

app = FastAPI(title="Küchenzettel API", description=description, version="0.1.0")

SettingsDep = Annotated[Settings, Depends(get_settings)]


class Health(BaseModel):
    status: str
    environment: str


@app.get("/health")
def health(settings: SettingsDep) -> Health:
    """Lebenszeichen für Cloud Run und lokale Tests."""
    return Health(status="ok", environment=settings.environment)
