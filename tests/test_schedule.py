import re
from pathlib import Path

WORKFLOW = Path(__file__).resolve().parent.parent / ".github" / "workflows" / "update.yml"
BANGKOK_OFFSET_HOURS = 7
SHOWN_BY_HOUR = 7  # the owner reads the dashboard at 07:00 Bangkok time


def scheduled_starts() -> list[tuple[int, int]]:
    """(hour, minute) in Bangkok time for every daily cron line in the workflow."""
    starts = []
    for minute, hour in re.findall(r'cron:\s*"(\d+) (\d+) \* \* \*"', WORKFLOW.read_text(encoding="utf-8")):
        starts.append(((int(hour) + BANGKOK_OFFSET_HOURS) % 24, int(minute)))
    return starts


def test_the_daily_update_is_scheduled_before_seven_in_the_morning_bangkok_time():
    starts = scheduled_starts()
    assert starts, "update.yml has no daily cron line"
    for hour, minute in starts:
        assert hour < SHOWN_BY_HOUR, f"the update starts at {hour:02d}:{minute:02d} Bangkok time, after 07:00"


def test_the_schedule_avoids_the_top_of_the_hour():
    # GitHub delays scheduled runs most at the start of each hour, when its queue is busiest.
    for hour, minute in scheduled_starts():
        assert minute != 0, f"the update starts on the hour ({hour:02d}:00 Bangkok), when GitHub delays it most"
