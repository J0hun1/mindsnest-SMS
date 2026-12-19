from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class BatchPublicOut(BaseModel):
    id: UUID
    code: str
    program: Literal["PNLE", "RTLE"]
    name: str
    modality: Literal["F2F"]
    capacity: int
    confirmed_count: int
    remaining_slots: int
    tuition_centavos: int
    min_downpayment_centavos: int
    cum_laude_discount_centavos: int
    magna_cum_laude_discount_centavos: int
    summa_cum_laude_discount_centavos: int
    start_date: date
    end_date: date
    access_expires_at: datetime
    schedule_summary: str | None = None
    is_open_for_registration: bool
