/**
 * main.tsx reads the CSRF token at boot only where the page checks an emailed invitation as it loads
 * (`checksInvitationOnLoad`): where the router draws the sign-up page (`BusinessSignUpFlow`) and the query's
 * `invitation` is not empty, which `RobotTeamSignUpFlow` then posts to `/api/account-invitations/inspect`. `/api/csrf`
 * sets a cookie, so an address whose page posts nothing as it loads reads nothing at boot. The addresses below are
 * checked against wouter's own `<Switch>` over the route table, so the two agree on letter case, a trailing `/` and the
 * rest of wouter's matching.
 */
import { renderToString } from "react-dom/server";
import { Route, Router, Switch } from "wouter";
import { describe, expect, it } from "vitest";
import { appRoutes, checksInvitationOnLoad, matchAppRoute } from "@/app/routes";

const SignUpPage = matchAppRoute("/signup/business")!.component;

/** Whether wouter, given `path`, draws the sign-up page from the route table (first match wins, as in `AppRoot`). */
function wouterDrawsSignUpPage(path: string): boolean {
  const routes = appRoutes.map((route, index) => {
    const Drawn = () => (route.component === SignUpPage ? "sign-up page" : "another page");
    return route.path ? <Route key={index} path={route.path} component={Drawn} /> : <Route key={index} component={Drawn} />;
  });
  return renderToString(<Router ssrPath={path}><Switch>{routes}</Switch></Router>) === "sign-up page";
}

// Each address wouter draws the sign-up page for: the emailed link's, `/signup`, and their letter-case, trailing-slash
// and percent-encoded forms.
const SIGN_UP_PAGE = [
  "/signup/business", "/signup", "/signup/business/", "/signup/", "/Signup/Business", "/SIGNUP/BUSINESS/", "/SignUp",
  "/sign%75p/business",
];
// Other pages. `/join` and `/signup/robot-team` send the visitor on to the sign-up page, which then reads its token
// when it mounts, as before.
const OTHER_PAGES = [
  "/jobs", "/sign-in", "/", "/post", "/contact/robot-team", "/capture-upload/abc", "/signup/robot-team",
  "/signup/site-operator", "/join", "/signup/business/extra", "/signupbusiness", "/signup//business", "/signup/business//",
  "//signup",
];

describe("checksInvitationOnLoad", () => {
  it("is true on the sign-up page with an invitation, at each address wouter draws that page for", () => {
    for (const path of SIGN_UP_PAGE) {
      expect(wouterDrawsSignUpPage(path), path).toBe(true);
      expect(checksInvitationOnLoad(path, "?invitation=abc"), path).toBe(true);
    }
    expect(checksInvitationOnLoad("/signup/business", "?persona=site_operator&invitation=abc&source=email")).toBe(true);
  });

  it("is false on the sign-up page when the query has no invitation to check", () => {
    for (const path of ["/signup/business", "/signup"]) {
      for (const search of ["", "?invitation=", "?persona=robot_team", "?buyerType=robot_team&source=signup-route",
        "?persona=robot_team&invitation=", "?Invitation=abc", "?invitations=abc"]) {
        expect(checksInvitationOnLoad(path, search), `${path}${search}`).toBe(false);
      }
    }
  });

  it("is false on any other page, with an invitation or without", () => {
    for (const path of OTHER_PAGES) {
      expect(wouterDrawsSignUpPage(path), path).toBe(false);
      expect(checksInvitationOnLoad(path, "?invitation=abc"), path).toBe(false);
      expect(checksInvitationOnLoad(path, ""), path).toBe(false);
    }
  });
});
