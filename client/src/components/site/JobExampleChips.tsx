import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { TaskIcon, type TaskIconKey } from "./BenchArt";

/** Bench's drawn job icon for each example (2026-12-11), in place of the general icons. */
const STARTER_ICON: Record<string, TaskIconKey> = {
  pack: "pack-orders", fold: "fold-towels", palletize: "stack-cases", portion: "portion-food", totes: "move-totes", sort: "sort-items",
};

/**
 * The six example jobs on the posting form, offered only while the description box is empty (2026-12-06 redesign).
 * A press puts the example's words in the box, as typing would (the form's own change handlers run), and moves the
 * cursor to its end for the site to add to; the example's hints go under the box (`onPick`, owner, 2026-12-07). Nothing is posted: the site still presses "Post my job" itself.
 */
export function JobExampleChips({ textareaId, onPick }: { textareaId: string; onPick?: (key: string) => void }) {
  function fill(key: string, words: string) {
    onPick?.(key);
    const box = document.getElementById(textareaId);
    if (!(box instanceof HTMLTextAreaElement)) return;
    // React tracks the value it last set; the native setter and an input event make it see this as typed text.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, words);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.focus();
    box.setSelectionRange(words.length, words.length);
  }
  return <div className="job-example-chips" role="group" aria-labelledby={`${textareaId}-examples`}>
    <p className="bare-helper" id={`${textareaId}-examples`}>{JOB_EXAMPLES_TITLE}</p>
    <ul>
      {JOB_EXAMPLES.map(example => <li key={example.key}>
        <button type="button" className="dj-starter" onClick={() => fill(example.key, example.starter)}>
          <TaskIcon kind={STARTER_ICON[example.key] ?? "pack-orders"} />{example.title}
        </button>
      </li>)}
    </ul>
  </div>;
}
