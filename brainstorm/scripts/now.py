#!/usr/bin/env python3
from datetime import datetime, timedelta, timezone

CST = timezone(timedelta(hours=8))
print(datetime.now(CST).strftime("%Y-%m-%dT%H:%M:%S") + "+08:00")
