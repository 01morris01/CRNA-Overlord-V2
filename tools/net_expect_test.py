"""uv run -q python tools/net_expect_test.py : the expected sign-in 401 is named; any other 401/403 still fails."""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from net_expect import filter_errors, unexpected_denials

B = "http://127.0.0.1:8436"
LOGIN = {"method": "POST", "url": B + "/api/sync/login", "status": 401}
REG = {"method": "POST", "url": B + "/api/sync/register", "status": 200}
LOGIN_OK = {"method": "POST", "url": B + "/api/sync/login", "status": 200}
LINE = "console: Failed to load resource: the server responded with a status of 401 (Unauthorized)"


class T(unittest.TestCase):
    def test_signed_out_login_then_register_is_expected(self):
        errs, exp, bad = filter_errors([LINE], [LOGIN, REG, LOGIN_OK])
        self.assertEqual((errs, len(exp), bad), ([], 1, []))
    def test_unexpected_401_on_another_url_fails(self):
        other = {"method": "GET", "url": B + "/api/sync/slot/preop", "status": 401}
        errs, exp, bad = filter_errors([LINE, LINE], [LOGIN, REG, other])
        self.assertEqual(bad, [other]); self.assertEqual(len(errs), 1)
    def test_403_on_the_login_url_fails(self):
        r = dict(LOGIN, status=403); errs, exp, bad = filter_errors(["console: x status of 403 (Forbidden)"], [r, REG])
        self.assertEqual(bad, [r]); self.assertEqual(len(errs), 1)
    def test_second_login_401_fails(self):
        errs, exp, bad = filter_errors([LINE, LINE], [LOGIN, REG, LOGIN])
        self.assertEqual(len(bad), 1); self.assertEqual(len(errs), 1)
    def test_login_401_without_register_fails(self):
        errs, exp, bad = filter_errors([LINE], [LOGIN])
        self.assertEqual((len(bad), len(errs)), (1, 1))
    def test_other_method_on_login_url_fails(self):
        r = dict(LOGIN, method="GET"); self.assertEqual(unexpected_denials([r, REG])[1], [r])
    def test_no_denials(self):
        self.assertEqual(filter_errors([], [LOGIN_OK]), ([], [], []))


if __name__ == "__main__": unittest.main()
