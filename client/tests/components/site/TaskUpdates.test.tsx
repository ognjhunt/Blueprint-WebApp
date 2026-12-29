import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TaskUpdates } from "@/components/site/TaskUpdates";
import { CHOICES_CHANGED } from "@/lib/measurementConsent";
import { PAY_PERMISSION } from "@/lib/matchDetails";
import { REVIEW_PERMISSION } from "@/lib/paidSource";
import { DESTINATION_NOTICE, DESTINATION_PERMISSION, ROUNDUP_VERSION, WAITLIST_VERSION } from "@/lib/taskUpdates";

vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (headers: object) => headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: object) => headers }));

const metrics = vi.hoisted(() => ({ measure: vi.fn(), measureResponse: vi.fn(), reviewAd: vi.fn() }));
vi.mock("@/lib/visitMetrics", () => ({
  ...metrics,
  measurementHeaders: () => ({ "X-Fullshift-Visit": "visit" }),
}));

const links = vi.hoisted(() => ({ linkStep: vi.fn() }));
vi.mock("@/lib/linkActivity", () => links);

const received = () => new Response(JSON.stringify({ ok: true }), { status: 202 });
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  metrics.measure.mockClear();
  metrics.measureResponse.mockClear();
  metrics.reviewAd.mockReset();
  fetchMock.mockReset().mockImplementation(async () => received());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const job = { kind: "palletizing", task: "Stack sealed cases.", source: "accepted" } as const;
const form = () => render(<TaskUpdates task={job} />);
const watch = () => render(<TaskUpdates task={job} compact watch={{ clarify: vi.fn(), pay: 25 }} />);
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sent = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
function email() {
  change("Work email", "me@fixture.example");
}
async function send() {
  await act(async () => { fireEvent.submit(screen.getByLabelText("Work email").closest("form")!); });
}

it("asks about one setup, and keeps the state and limits read from the job although their fields are not shown", async () => {
  const suggested = { barrier: "price", maximum: { value: 18, unit: "usd_robot_hour" }, minimum: { value: 90, unit: "good_units_hour" } } as const;
  render(<TaskUpdates task={job} compact setup="setup-fixture" initialState="TX" suggested={suggested} watch={{ clarify: vi.fn(), pay: 25 }} />);
  expect(screen.queryByLabelText("How are you involved in this job?")).toBeNull();
  expect(screen.getByText("From your description: Texas · Lower price · up to $18 a robot-hour · At least 90 good units an hour")).toBeInTheDocument();
  email();
  await send();
  expect(sent()).toEqual({ request: { ...job, email: "me@fixture.example", state: "TX", criterion: suggested, setup: "setup-fixture", consent: WAITLIST_VERSION } });
});

it("asks where the setup would go once somebody has asked about it, under its own permission", async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, editToken: "local-edit" }), { status: 202 }));
  render(<TaskUpdates task={job} compact setup="setup-fixture" initialState="TX" watch={{ clarify: vi.fn(), pay: 25 }} />);
  expect(screen.queryByText("Where would it go?")).toBeNull();
  email();
  await send();
  expect(screen.getByLabelText("Who receives it?")).not.toBeVisible();
  fireEvent.click(screen.getByText("Optional site and delivery details"));
  const group = screen.getByRole("group", { name: "Where would it go?" });
  expect(group).toHaveTextContent("Optional. It helps us check that the setup fits. This isn’t an order.");
  // What it is for, who sees it and how to delete it, right by the button.
  expect(screen.getByText(DESTINATION_NOTICE)).toBeVisible();
  // The setup is found, so nothing here is about a match any more.
  expect(screen.queryByText("Add job details")).toBeNull();
  for (const [label, value] of [["Who receives it?", " Sam Rivera "], ["Their phone or email", "(555) 010-4477"], ["Delivery address", "500 Example Street, Fort Worth, TX 76102"],
    ["When can it be delivered?", "Weekdays, 8 am to 3 pm"], ["Where exactly will it stand?", "Packing area"], ["Power outlet there?", "yes"]]) change(label, value);
  expect(screen.getByLabelText("Narrowest door on the way in, in inches (optional)")).not.toBeRequired();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 400 }));
  const save = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save these details" })); }); };
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("Check the phone number or email, then save again.");
  await save();
  expect(fetchMock.mock.calls[2][0]).toBe("/api/task-updates/destination");
  expect(sent(2)).toEqual({ token: "local-edit", destination: { name: "Sam Rivera", contact: "(555) 010-4477", address: "500 Example Street, Fort Worth, TX 76102",
    hours: "Weekdays, 8 am to 3 pm", spot: "Packing area", power: true, permission: DESTINATION_PERMISSION } });
  expect(screen.getByText("Saved. You can change this here until 30 minutes after you asked.")).toBeInTheDocument();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 409 }));
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("We can’t save this here anymore.");
});

it("asks where the setup would go beside a robot offer too, where nothing is asked about a match", async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, editToken: "local-edit" }), { status: 202 }));
  render(<TaskUpdates task={job} compact setup="setup-fixture" initialState="TX" />);
  email();
  await send();
  fireEvent.click(screen.getByText("Optional site and delivery details"));
  for (const [label, value] of [["Who receives it?", "Sam Rivera"], ["Their phone or email", "(555) 010-4477"], ["Delivery address", "500 Example Street, Fort Worth, TX 76102"],
    ["When can it be delivered?", "Weekdays"], ["Where exactly will it stand?", "Packing area"]]) change(label, value);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save these details" })); });
  expect(fetchMock.mock.calls[1][0]).toBe("/api/task-updates/destination");
  expect(sent(1)).toMatchObject({ token: "local-edit", destination: { name: "Sam Rivera" } });
});

it("joins the waitlist in one step and normalizes an edited description", async () => {
  form();
  fireEvent.click(screen.getByRole("button", { name: "Edit update description" }));
  change("Description for private updates", "Stack sealed cases.\nWrap each pallet.");
  email();
  await send();

  expect(fetchMock).toHaveBeenCalledOnce();
  expect(fetchMock).toHaveBeenCalledWith("/api/task-updates/waitlist", expect.objectContaining({
    method: "POST", referrerPolicy: "no-referrer", cache: "no-store",
    headers: expect.objectContaining({ "X-Fullshift-Visit": "visit" }),
  }));
  expect(sent()).toEqual({ request: { kind: "palletizing", task: "Stack sealed cases. Wrap each pallet.", source: "edited",
    email: "me@fixture.example", consent: WAITLIST_VERSION } });
  expect(screen.getByRole("heading", { name: "Thanks for your request!" })).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("We’ll email you when we’ve verified a robot setup for your job. Past unsubscribes still apply.");
  expect(screen.queryByLabelText("Verification code")).toBeNull();
  expect(screen.queryByLabelText("Work email")).toBeNull();
  expect(screen.queryByRole("button", { name: "Save details" })).toBeNull();
  expect(metrics.measureResponse).not.toHaveBeenCalled();
});

it("sends a normalized optional city", async () => {
  form();
  expect(screen.getByLabelText("Job site city (optional)")).not.toBeRequired();
  change("Job site city (optional)", "  Coeur   d’Alene ");
  email();
  await send();
  expect(sent().request.city).toBe("Coeur d’Alene");
});

it("accepts a blank city and explains how to correct invalid input", async () => {
  form();
  email();
  change("Job site city (optional)", "21 Warehouse Road");
  await send();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("Enter just the city name");
  change("Job site city (optional)", "  ");
  await send();
  expect(sent().request).not.toHaveProperty("city");
});

it("retains optional matching details and sends roundup and pay only when selected", async () => {
  watch();
  fireEvent.click(screen.getByText("Add job details"));
  change("How are you involved in this job?", "team");
  fireEvent.click(screen.getByRole("checkbox", { name: "Monthly roundup of new robot demos" }));
  expect(screen.getByRole("checkbox", { name: /pay/i })).not.toBeChecked();
  fireEvent.click(screen.getByRole("checkbox", { name: /pay/i }));
  email();
  await send();
  expect(sent().request).toMatchObject({ roundup: ROUNDUP_VERSION, details: { role: "team", wage: { hourly: 25, permission: PAY_PERMISSION } } });
  expect(screen.queryByText("Add job details")).toBeNull();
});

it("keeps the pay estimate and roundup out of an ordinary signup", async () => {
  watch();
  email();
  await send();
  expect(sent().request).not.toHaveProperty("roundup");
  expect(sent().request.details?.wage).toBeUndefined();
});

it.each(["ad-a", "ad-b", undefined])("re-checks the opted-in review permission against the latest eligible ad (%s)", async currentAd => {
  metrics.reviewAd.mockReturnValue("ad-a");
  form();
  const permission = screen.getByRole("checkbox", { name: /link this job’s review/i });
  expect(permission).not.toBeChecked();
  fireEvent.click(permission);
  metrics.reviewAd.mockReturnValue(currentAd);
  email();
  await send();
  expect(sent().reviewPermission).toBe(currentAd === "ad-a" ? REVIEW_PERMISSION : undefined);
});

it("clears the review checkbox when eligibility changes", async () => {
  metrics.reviewAd.mockReturnValue("ad-a");
  form();
  fireEvent.click(screen.getByRole("checkbox", { name: /link this job’s review/i }));
  metrics.reviewAd.mockReturnValue("ad-b");
  act(() => { window.dispatchEvent(new Event(CHOICES_CHANGED)); });
  expect(screen.getByRole("checkbox", { name: /link this job’s review/i })).not.toBeChecked();
  email();
  await send();
  expect(sent()).not.toHaveProperty("reviewPermission");
});

it("keeps the answers and lets the site try again after a failure or invalid receipt", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false }), { status: 202 }));
  form();
  email();
  change("Job site city (optional)", "Boise");
  await send();
  expect(screen.getByRole("alert")).toHaveTextContent("The waitlist is temporarily unavailable");
  await send();
  expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t confirm your request");
  await send();
  expect(sent(2)).toEqual(sent(0));
  expect(screen.getByRole("heading", { name: "Thanks for your request!" })).toBeInTheDocument();
});

it("keeps an old response from replacing the form for a different job", async () => {
  let respond!: (response: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
  const view = form();
  email();
  await send();
  view.rerender(<TaskUpdates task={{ ...job, task: "Stack open cartons." }} />);
  await act(async () => { respond(received()); });
  expect(screen.queryByText("Thanks for your request!")).toBeNull();
  email();
  await send();
  expect(sent(1).request.task).toBe("Stack open cartons.");
  expect(screen.getByRole("heading", { name: "Thanks for your request!" })).toBeInTheDocument();
});

it("edits matching details in the same tab without verifying or sending email again", async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, editToken: "local-edit" }), { status: 202 }));
  watch();
  fireEvent.click(screen.getByText("Add job details"));
  change("How are you involved in this job?", "team");
  email();
  await send();
  expect(screen.getByText("You can edit a new request here for 30 minutes.")).toBeInTheDocument();
  expect(screen.getByLabelText("How are you involved in this job?")).toHaveValue("team");
  change("Job site city (optional)", "Boise");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save details" })); });
  expect(fetchMock.mock.calls[1][0]).toBe("/api/task-updates/details");
  expect(sent(1)).toMatchObject({ token: "local-edit", city: "Boise", details: { role: "team" } });
  expect(sent(1)).not.toHaveProperty("email");
  expect(screen.getByText("Your job details are saved.")).toBeInTheDocument();

  fetchMock.mockResolvedValueOnce(new Response(null, { status: 409 }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save details" })); });
  expect(screen.getByRole("alert")).toHaveTextContent("Use the private link in your welcome email to manage saved answers.");
  expect(screen.queryByLabelText("Verification code")).toBeNull();
});

it("keeps the submitted question and answer when a late review changes the matching form", async () => {
  let respond!: (response: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
  const firstQuestion = "Which boxes?";
  const view = render(<TaskUpdates task={job} compact watch={{ question: firstQuestion, clarify: vi.fn() }} />);
  fireEvent.click(screen.getByText("Add job details"));
  change(firstQuestion, "The blue boxes.");
  email();
  await send();
  view.rerender(<TaskUpdates task={job} compact watch={{ question: "Which cartons?", clarify: vi.fn() }} />);
  await act(async () => { respond(new Response(JSON.stringify({ ok: true, editToken: "local-edit" }), { status: 202 })); });
  expect(screen.getByLabelText(firstQuestion)).toHaveValue("The blue boxes.");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save details" })); });
  expect(sent(1).details.followUp).toEqual({ question: firstQuestion, answer: "The blue boxes." });
});

it("retains an unsent address across corrections and starts fresh after a completed signup", async () => {
  const view = form();
  email();
  view.rerender(<TaskUpdates task={{ ...job, task: "Stack sealed cases on pallets." }} />);
  expect(screen.getByLabelText("Work email")).toHaveValue("me@fixture.example");
  await send();
  expect(sent().request.task).toBe("Stack sealed cases on pallets.");
  view.rerender(<TaskUpdates task={job} />);
  expect(screen.getByLabelText("Work email")).toHaveValue("");
  expect(screen.queryByText("Thanks for your request!")).toBeNull();
});

it("keeps early progress and editorial choices independent of a match request",async()=>{
  const {PROGRESS_VERSION}=await import("@/lib/taskUpdates");
  watch();
  const box=screen.getByLabelText(/Also tell me about progress/);
  expect(box).not.toBeChecked();
  fireEvent.click(box);
  email();
  await send();
  expect(sent().request.progress).toBe(PROGRESS_VERSION);
  expect(sent().request.roundup).toBeUndefined();
});

it("explains a mail hold and can withdraw just the new signup without a welcome email", async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, editToken: "local-edit", mailPaused: true }), { status: 202 }));
  watch();
  email();
  await send();
  expect(screen.getByText(/Email is paused/)).toBeInTheDocument();
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ok:true}), {status:200}));
  const yes = vi.spyOn(window, "confirm").mockReturnValue(true);
  try {
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Delete this new request" })); });
    expect(fetchMock.mock.calls[1][0]).toBe("/api/task-updates/withdraw-new");
    expect(sent(1)).toEqual({token:"local-edit"});
    expect(screen.getByText("Your new request was deleted.")).toBeInTheDocument();
  } finally { yes.mockRestore(); }
});

it("says to come back tomorrow only when a daily limit refused the signup", async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, code: "daily_limit" }), { status: 429 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, code: "network_limit" }), { status: 429 }))
    .mockResolvedValueOnce(new Response("Too many requests, please try again later.", { status: 429 }));
  form();
  email();
  await send();
  expect(screen.getByRole("alert")).toHaveTextContent("We can’t take more signups today. Please try again tomorrow.");
  await send();
  expect(screen.getByRole("alert")).toHaveTextContent("We can’t take more signups from your network today. Please try again tomorrow.");
  await send();
  expect(screen.getByRole("alert")).toHaveTextContent("Too many attempts. Wait a minute and try again.");
});

it("marks a private outreach link as signed up only on the waitlist’s receipt", async () => {
  links.linkStep.mockClear();
  form();
  email();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await send();
  expect(links.linkStep).not.toHaveBeenCalled();
  await send();
  expect(links.linkStep).toHaveBeenCalledWith("joined");
});

it.each([
  ["buy", "proof"], ["finance", "trial"], ["exploring", "proposal"], ["buy", "discuss"], ["exploring", "alerts"],
])("shows %s and %s before email signup and sends them only on request", async (payment, nextStep) => {
  render(<TaskUpdates task={job} compact emailToggle="example" />);
  const group = screen.getByRole("group", { name: "Your preferences" });
  expect(group).toBeVisible();
  expect(group.closest("details")).toBeNull();
  expect(screen.getByLabelText("Work email")).not.toBeVisible();
  change("How would you prefer to pay?", payment);
  change("What would help you decide?", nextStep);
  expect(screen.getByLabelText("Work email")).not.toBeVisible();
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Email me when there’s a match"));
  email();
  await send();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(sent().request.details).toEqual({ preferences: { payment, nextStep } });
  expect(sent().request.roundup).toBeUndefined();
  expect(sent().request.progress).toBeUndefined();
  expect(sent().reviewPermission).toBeUndefined();
});

it("clears suggested choices without turning them into an answer or asking anything extra", async () => {
  render(<TaskUpdates task={job} compact watch={{ clarify: vi.fn() }}
    preferences={{ payment: "finance", nextStep: "trial", fromDescription: ["payment", "nextStep"] }} />);
  expect(screen.getByText(/Suggested from your description/)).toBeVisible();
  change("Equipment preference", "");
  change("Preferred next step", "");
  expect(screen.queryByText(/Suggested from your description/)).toBeNull();
  email();
  await send();
  expect(sent().request.details?.preferences).toBeUndefined();
});

it("asks for missing answers only, preserves corrections and keeps a trial separate from consent", async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, editToken: "local-edit" }), { status: 202 }));
  render(<TaskUpdates task={job} compact watch={{ clarify: vi.fn(), pay: 25 }}
    preferences={{ payment: "finance", robotHours: 40, monthlyBudget: 2000, fromDescription: ["payment", "robotHours", "monthlyBudget"] }} />);
  expect(screen.queryByLabelText(/How would you prefer/)).toBeNull();
  expect(screen.getByLabelText(/Equipment preference/)).toHaveValue("finance");
  change("Available robot hours per week", "36");
  change("Monthly limit including equipment and service", "");
  change("What would help you decide?", "trial");
  change("Who would approve a purchase?", "approval");
  email();
  await send();
  const preferences = { payment: "finance", robotHours: 36, nextStep: "trial", authority: "approval", fromDescription: ["payment"] };
  const request = sent().request;
  expect(request.details).toEqual({ preferences });
  expect(request.consent).toBe(WAITLIST_VERSION);
  expect(request.roundup).toBeUndefined();
  expect(request.progress).toBeUndefined();
  expect(screen.getByLabelText("Available robot hours per week")).toHaveValue(36);
  change("Equipment preference", "buy");
  await act(async () => { fireEvent.submit(screen.getByLabelText("Available robot hours per week").closest("form")!); });
  expect(sent(1).details.preferences).toEqual({ payment: "buy", robotHours: 36, nextStep: "trial", authority: "approval" });
});

it("does not carry suggestions into an edited job", async () => {
  render(<TaskUpdates task={job} watch={{ clarify: vi.fn() }}
    preferences={{ monthlyBudget: 3000, fromDescription: ["monthlyBudget"] }} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit update description" }));
  change("Description for private updates", "Stack empty bins.");
  email();
  await send();
  expect(sent().request.details?.preferences).toBeUndefined();
});

it("accepts the suggested plan with one click and keeps it separate from signup", async () => {
  render(<TaskUpdates task={job} compact preferences={{ nextStep: "proof", monthlyBudget: 1800, fromDescription: ["nextStep", "monthlyBudget"] }} />);
  fireEvent.click(screen.getByText("These answers look right"));
  expect(fetchMock).not.toHaveBeenCalled();
  email();
  await send();
  expect(sent().request.details.preferences).toEqual({ nextStep: "proof", monthlyBudget: 1800 });
});

it("asks ownership and management separately, leaves management blank and clears stale choices", async () => {
  render(<TaskUpdates task={job} compact emailToggle="example" />);
  const manager = "Who should manage the robot?";
  const payment = "How would you prefer to pay?";
  expect(screen.queryByLabelText(manager)).toBeNull();
  change(payment, "finance");
  expect(screen.getByLabelText(manager)).toHaveValue("");
  change(manager, "team");
  change(payment, "exploring");
  expect(screen.queryByLabelText(manager)).toBeNull();
  change(payment, "buy");
  expect(screen.getByLabelText(manager)).toHaveValue("");
  change(manager, "fullshift");
  change("What would help you decide?", "trial");
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Email me when there’s a match"));
  email();
  await send();
  expect(sent().request.details.preferences).toEqual({ payment: "buy", management: "fullshift", nextStep: "trial" });
  expect(JSON.stringify(metrics.measure.mock.calls)).not.toMatch(/fullshift|management|buy|trial/);
});

it("lets the requester confirm visible choices without confirming a suggested budget or management", async () => {
  render(<TaskUpdates task={job} compact preferences={{ payment: "finance", nextStep: "trial", monthlyBudget: 2500,
    fromDescription: ["payment", "nextStep", "monthlyBudget"] }} />);
  expect(screen.queryByLabelText("Who should manage the robot?")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Confirm both choices" }));
  expect(screen.getByLabelText("Who should manage the robot?")).toHaveValue("");
  expect(fetchMock).not.toHaveBeenCalled();
  email();
  await send();
  expect(sent().request.details.preferences).toEqual({ payment: "finance", nextStep: "trial",
    monthlyBudget: 2500, fromDescription: ["monthlyBudget"] });
});
