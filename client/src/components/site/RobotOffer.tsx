import { Check, ScanLine, ShieldCheck, Activity } from "lucide-react";
import { activeRate } from "@/lib/managedContract";
import { usd } from "@/lib/jobEstimate";
import "./robot-offer.css";

export type Requirements = {
  pace?: number | null;
  goal?: { target: number; strict: boolean } | null;
  unit?: string;
  current?: boolean;
  hours?: number | null;
  dailyLimit?: number;
};

const number = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });

// Only compare readings from a single eligible run. Never round a rate
// upward to pass a target, or treat the platform minimum as the user's goal.
export function RunComparison({
  requirements: { pace, goal, unit = "units", current, hours, dailyLimit },
  right,
  tries,
  rate,
}: {
  requirements: Requirements;
  right: number;
  tries: number;
  rate: number;
}) {
  const needed = pace && pace > 0 ? pace : null;
  const met = (ok: boolean) =>
    ok ? (
      <span className="ro-pass">
        <Check aria-hidden size={16} strokeWidth={2.7} />
        <span className="sr-only">Target met</span>
      </span>
    ) : (
      <span className="ro-miss">Below target</span>
    );
  const percentage = Math.floor((right * 10000) / tries) / 100;
  return (
    <table className="ro-compare" aria-label="Your requirements compared with the robot test">
      <thead>
        <tr>
          <th scope="col">Measure</th>
          <th scope="col">{current ? "Your job" : "Your target"}</th>
          <th scope="col">Test result</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">{unit[0].toUpperCase() + unit.slice(1)} per hour</th>
          <td>{needed ? number(Math.ceil(needed * 10000) / 10000) : "Not given"}</td>
          <td>
            <strong>~{number(Math.floor(rate * 10000) / 10000)}</strong>
            {needed ? met(rate >= needed) : null}
          </td>
        </tr>
        <tr>
          <th scope="row">Success rate</th>
          <td>{goal ? (goal.strict ? "Over " : "") + number(goal.target) + "%" : "Not given"}</td>
          <td>
            <strong>{number(percentage)}%</strong>
            {goal ? met(goal.strict ? right * 100 > goal.target * tries : right * 100 >= goal.target * tries) : null}
          </td>
        </tr>
        {dailyLimit && (
          <tr>
            <th scope="row">Hours per day</th>
            <td>{hours ? number(hours) : "Unknown"}</td>
            <td><strong>Up to {dailyLimit}</strong>
              <span className={hours && hours > dailyLimit ? "ro-miss" : "ro-policy"}>
                {hours && hours > dailyLimit ? "Partial coverage" : "Starting limit"}
              </span>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

export function FullshiftService() {
  return (
    <section className="ro-service" aria-labelledby="ro-service-title">
      <h2 id="ro-service-title">You own the robot. We manage it.</h2>
      <ul>
        <li>
          <ScanLine aria-hidden />
          <div>
            <strong>Choose the right setup</strong>
            <p>We select the equipment and AI, then confirm the fit and full cost with you before you buy.</p>
          </div>
        </li>
        <li>
          <ShieldCheck aria-hidden />
          <div>
            <strong>Coordinate installation and safety</strong>
            <p>
              We coordinate delivery, safety planning and installation with qualified professionals. Once the robot is
              installed, we check each agreed shift with you.
            </p>
          </div>
        </li>
        <li>
          <Activity aria-hidden />
          <div>
            <strong>Keep it running</strong>
            <p>
              We run the AI, analyze output and errors, and alert your team to problems. When repairs are needed,
              we coordinate with a technician.
            </p>
          </div>
        </li>
      </ul>
      <p className="ro-price">
        <strong>{usd(activeRate)} per active hour</strong> for AI, plus{" "}
        <strong>
          {usd(100)}–{usd(500)} a month
        </strong>{" "}
        for management. One rate covers the whole station, even with two arms. No hourly charge while it waits.
      </p>
    </section>
  );
}
