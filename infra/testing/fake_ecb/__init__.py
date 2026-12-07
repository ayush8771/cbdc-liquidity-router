"""TEST-ONLY fake ECB provider, for Phase 3.3-L's **S5** transport fault set.

Outside the ingestion build context, so it cannot enter the image. It opens no
socket, names no host and imports nothing from `cbdc_ingestion`, `src/` or
`services/`: the two sides meet by duck typing, exactly as the A-4 fake provider
does. **The faults are simulated in-process**, which is what the authorization
asks for — T-1 to T-6 are exercised here, and the provider is contacted only
once the whole set passes.
"""
from .provider import (
    CLEAN_CSV,
    ECB_FAULTS,
    SIMULATION_KIND,
    ClientFailure,
    FakeEcb,
    FakeResponse,
    clean_csv,
)

__all__ = ["CLEAN_CSV", "ECB_FAULTS", "SIMULATION_KIND", "ClientFailure",
           "FakeEcb", "FakeResponse", "clean_csv"]
