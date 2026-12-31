"""The background worker reads its Redis from REDIS_URL and offers a health job."""

from kyudo_api.worker import WorkerSettings, ping


def test_worker_has_the_ping_job_and_redis_from_settings() -> None:
    assert ping in WorkerSettings.functions
    assert WorkerSettings.redis_settings.host
    assert WorkerSettings.max_jobs >= 1


async def test_ping_job_answers() -> None:
    assert await ping({}) == "pong"


def test_the_worker_offers_the_two_jobs_the_api_queues() -> None:
    names = {function.__name__ for function in WorkerSettings.functions}
    assert {"start_run", "resume_run"} <= names
