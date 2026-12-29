from __future__ import annotations

import re
from pathlib import Path

import pytest

README = (Path(__file__).resolve().parents[1] / "README.md").read_text(encoding="utf-8")
EXAMPLES = re.findall(r"```python\n(.*?)```", README, flags=re.DOTALL)


@pytest.mark.parametrize("example", EXAMPLES)
def test_the_examples_run(example: str) -> None:
    namespace: dict[str, object] = {"__name__": "example"}
    exec(compile(example, "README.md", "exec"), namespace)


def test_the_list_example_answers_requests() -> None:
    from fastapi.testclient import TestClient

    namespace: dict[str, object] = {"__name__": "example"}
    exec(compile(EXAMPLES[0], "README.md", "exec"), namespace)
    client = TestClient(namespace["app"])  # type: ignore[arg-type]

    discovery = client.get("/records/discovery/", params={"status": "open"})
    assert discovery.json()["contract"] == "command-center.resource_discovery@v1"
    assert client.get("/records/discovery/", params={"limit": 1}).status_code == 400
    assert client.get("/records/").json()["pageInfo"]["totalItems"] == 1
