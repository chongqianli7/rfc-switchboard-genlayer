# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
import json
import re
from genlayer import *


def catalog(number: int) -> dict:
    url = f"https://www.rfc-editor.org/rfc/rfc{number}.json"
    response = gl.nondet.web.get(url)
    if response.status == 404:
        return {}
    if response.status != 200 or response.body is None:
        raise gl.vm.UserError("CATALOG_UNAVAILABLE")
    document = json.loads(response.body)
    if document["doc_id"] != f"RFC{number}":
        raise gl.vm.UserError("CATALOG_ID_MISMATCH")
    return document


def relationship(previous: int, candidate: int) -> str:
    old, new = catalog(previous), catalog(candidate)
    if not old or not new:
        return "NOT_FOUND"
    forward = f"RFC{candidate}" in old["obsoleted_by"]
    backward = f"RFC{previous}" in new["obsoletes"]
    if forward != backward:
        return "CATALOG_INCONSISTENT"
    if forward:
        return "OBSOLETES"
    if f"RFC{previous}" in new["updates"]:
        return "UPDATES_ONLY"
    return "NO_DIRECT_SUCCESSION"


class Switchboard(gl.Contract):
    lanes: TreeMap[str, str]
    tickets: TreeMap[u256, str]
    total: u256

    def __init__(self):
        self.total = u256(0)

    @gl.public.write
    def open_lane(self, name: str, current: u256, reviewer: str):
        owner = str(gl.message.sender_address).lower()
        reviewer = str(Address(reviewer)).lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,39}", name):
            raise gl.vm.UserError("INVALID_LANE")
        if reviewer == owner or reviewer == "0x" + "0" * 40 or not 1 <= current <= 99999:
            raise gl.vm.UserError("INVALID_TERMS")
        key = owner + "/" + name
        if key in self.lanes:
            raise gl.vm.UserError("LANE_EXISTS")
        self.lanes[key] = json.dumps({"owner": owner, "reviewer": reviewer, "name": name,
                                     "current": int(current), "revision": 0})

    @gl.public.write
    def propose(self, name: str, candidate: u256):
        key = str(gl.message.sender_address).lower() + "/" + name
        lane = json.loads(self.lanes[key])
        if not 1 <= candidate <= 99999 or candidate == lane["current"]:
            raise gl.vm.UserError("INVALID_CANDIDATE")
        self.total = u256(self.total + 1)
        self.tickets[self.total] = json.dumps({"lane": key, "previous": lane["current"],
            "base": lane["revision"], "candidate": int(candidate), "status": "PROPOSED", "reason": ""})

    @gl.public.write
    def verify(self, identifier: u256):
        ticket = json.loads(self.tickets[identifier])
        key = ticket["lane"]
        lane = json.loads(self.lanes[key])
        if lane["reviewer"] != str(gl.message.sender_address).lower():
            raise gl.vm.UserError("REVIEWER_REQUIRED")
        if ticket["status"] != "PROPOSED":
            raise gl.vm.UserError("ALREADY_REVIEWED")
        if ticket["base"] != lane["revision"]:
            raise gl.vm.UserError("STALE_REFERENCE")
        previous, candidate = ticket["previous"], ticket["candidate"]

        def report() -> str:
            return relationship(previous, candidate)

        verdict = gl.eq_principle.strict_eq(report)
        if verdict == "CATALOG_INCONSISTENT":
            raise gl.vm.UserError(verdict)
        ticket["reason"] = verdict
        ticket["status"] = "APPLIED" if verdict == "OBSOLETES" else "BLOCKED"
        if verdict == "OBSOLETES":
            lane["current"] = candidate
            lane["revision"] += 1
            self.lanes[key] = json.dumps(lane)
        self.tickets[identifier] = json.dumps(ticket)

    @gl.public.view
    def count(self) -> u256:
        return self.total

    @gl.public.view
    def lane(self, key: str) -> str:
        return self.lanes.get(key, "")

    @gl.public.view
    def ticket(self, identifier: u256) -> str:
        return self.tickets.get(identifier, "")
