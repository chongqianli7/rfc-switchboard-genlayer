"""Contract unit tests using an isolated host stub."""
import importlib.util
import json
import sys
import types
import unittest
from pathlib import Path

owner = "0x" + "1" * 40
reviewer = "0x" + "2" * 40

class Rejection(Exception):
    pass

gl = types.SimpleNamespace(
    Contract=object,
    vm=types.SimpleNamespace(UserError=Rejection),
    message=types.SimpleNamespace(sender_address=owner),
    public=types.SimpleNamespace(write=lambda f:f, view=lambda f:f),
    eq_principle=types.SimpleNamespace(strict_eq=lambda f:f()),
    nondet=types.SimpleNamespace(web=types.SimpleNamespace()),
)
sdk = types.ModuleType("genlayer")
sdk.gl, sdk.u256, sdk.TreeMap, sdk.Address = gl, int, dict, str
prior = sys.modules.get("genlayer")
sys.modules["genlayer"] = sdk
spec = importlib.util.spec_from_file_location("switchboard", Path(__file__).resolve().parents[1] / "contracts/switchboard.py")
module = importlib.util.module_from_spec(spec)
try:
    spec.loader.exec_module(module)
finally:
    if prior is None:
        del sys.modules["genlayer"]
    else:
        sys.modules["genlayer"] = prior


class ProtocolTest(unittest.TestCase):
    def setUp(self):
        self.contract = module.Switchboard()
        self.contract.lanes, self.contract.tickets = {}, {}
        gl.message.sender_address = owner
        gl.eq_principle.strict_eq = lambda f:f()
        self.contract.open_lane("docs", 7231, reviewer)
        self.contract.propose("docs", 9110)

    def provide(self, matches=True, incoming=True, status=200):
        def get(url):
            number = int(url.rsplit("rfc", 1)[1].split(".")[0])
            body = {"doc_id": f"RFC{number}", "obsoleted_by": ["RFC9110"] if matches else [],
                    "obsoletes": ["RFC7231"] if incoming else [], "updates": ["RFC7231"]}
            return types.SimpleNamespace(status=status, body=json.dumps(body).encode())
        gl.nondet.web.get = get

    def test_apply_and_replay(self):
        self.provide()
        with self.assertRaisesRegex(Rejection, "REVIEWER_REQUIRED"):
            self.contract.verify(1)
        gl.message.sender_address = reviewer
        self.contract.verify(1)
        self.assertEqual(json.loads(self.contract.lane(owner+"/docs"))["current"], 9110)
        with self.assertRaisesRegex(Rejection, "ALREADY_REVIEWED"):
            self.contract.verify(1)

    def test_update_is_not_replacement(self):
        self.provide(matches=False, incoming=False)
        gl.message.sender_address = reviewer
        self.contract.verify(1)
        self.assertEqual(json.loads(self.contract.ticket(1))["reason"], "UPDATES_ONLY")
        self.assertEqual(json.loads(self.contract.lane(owner+"/docs"))["current"], 7231)

    def test_missing_source_blocks(self):
        self.provide(status=404)
        gl.message.sender_address = reviewer
        self.contract.verify(1)
        self.assertEqual(json.loads(self.contract.ticket(1))["reason"], "NOT_FOUND")

    def test_outage_and_catalog_disagreement_leave_ticket_proposed(self):
        self.provide(status=503)
        gl.message.sender_address = reviewer
        with self.assertRaisesRegex(Rejection, "CATALOG_UNAVAILABLE"):
            self.contract.verify(1)
        self.provide(matches=True, incoming=False)
        with self.assertRaisesRegex(Rejection, "CATALOG_INCONSISTENT"):
            self.contract.verify(1)
        self.assertEqual(json.loads(self.contract.ticket(1))["status"],"PROPOSED")

    def test_validator_disagreement_has_no_state_effect(self):
        def disagree(callback):
            callback()
            raise Rejection("NO_EQUIVALENCE")
        self.provide()
        gl.message.sender_address = reviewer
        gl.eq_principle.strict_eq = disagree
        with self.assertRaisesRegex(Rejection,"NO_EQUIVALENCE"):
            self.contract.verify(1)
        self.assertEqual(json.loads(self.contract.lane(owner+"/docs"))["revision"],0)
        self.assertEqual(json.loads(self.contract.ticket(1))["status"],"PROPOSED")
