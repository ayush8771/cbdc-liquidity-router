"""Entry point: `python -m cbdc_ingestion`.

Starts the seeded generator and serves AD-1 §3.1's two paths until SIGINT or
SIGTERM, then stops the generator and closes the listener. No outbound connection is ever
opened. Nothing is written to disk **unless `CBDC_INGESTION_SPOOL_DIR` is set**,
which enables the Phase 3.4-S3 durable handoff spool in that one directory
(AD-3 H-1; the narrow AD-1 §3.6 amendment). Empty by default.
"""
from __future__ import annotations

import logging
import signal
import sys
import threading

from . import GENERATOR_VERSION, SOURCE_ID
from .http_api import make_server
from .service import IngestionService
from .settings import Settings, from_environment

logger = logging.getLogger("cbdc_ingestion")


def run(settings: Settings) -> int:
    logging.basicConfig(level=getattr(logging, settings.log_level, logging.INFO),
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    service = IngestionService(settings.seed, case_id=settings.case_id,
                               spool_dir=settings.spool_dir,
                               pair_interval_ms=settings.pair_interval_ms,
                               max_catchup=settings.max_catchup)
    if settings.uses_load_mode:
        # Phase 3.7-S (S2), owner decision Q-2. Logged at start-up, because a
        # run's report must state its rate (AD-12 §3.3 "Reporting"), and because
        # a process running at ten times the approved rate must say so.
        logger.warning("load mode %s: %.1f events/s over 4 pairs (synthetic only; D-24 default is 2/s)",
                       settings.load_mode, settings.events_per_second)
    server = make_server(service, host=settings.host, port=settings.port)
    stopping = threading.Event()

    def shutdown(signum, _frame) -> None:
        logger.info("signal %s received; stopping", signum)
        stopping.set()
        # shutdown() must not run on the serving thread; this handler does not serve.
        threading.Thread(target=server.shutdown, name="shutdown", daemon=True).start()

    for sig in (signal.SIGINT, getattr(signal, "SIGTERM", signal.SIGINT)):
        signal.signal(sig, shutdown)

    service.start()
    host, port = server.server_address[:2]
    paths = "/v1/latest" if service.spool is None else "/v1/latest, /v2/events"
    logger.info("serving %s and /healthz on http://%s:%s (generator %s, source %s, synthetic only)",
                paths, host, port, GENERATOR_VERSION, SOURCE_ID)
    try:
        server.serve_forever(poll_interval=0.2)
    finally:
        service.stop()
        server.server_close()
        logger.info("ingestion exited")
    return 0


def main() -> int:
    try:
        settings = from_environment()
    except ValueError as exc:
        print(f"ingestion configuration error: {exc}", file=sys.stderr)
        return 2
    return run(settings)


if __name__ == "__main__":  # pragma: no cover - process entry point
    raise SystemExit(main())
