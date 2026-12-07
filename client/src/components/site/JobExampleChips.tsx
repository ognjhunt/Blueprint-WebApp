import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE, firstJobBlank } from "@/lib/jobExamples";
import { JobExampleIconFor } from "./PublicParts";

/**
 * The six example jobs on the posting form, offered only while the description box is empty (2026-12-06 redesign).
 * A press puts the example's words in the box, as typing would (the form's own change handlers run), and selects the
 * first `[ ]` blank for the site to fill in (owner, 2026-12-07). Nothing is posted: the site still presses "Post my job" itself.
 */
export function JobExampleChips({ textareaId }: { textareaId: string }) {
  function fill(words: string) {
    const box = document.getElementById(textareaId);
    if (!(box instanceof HTMLTextAreaElement)) return;
    // React tracks the value it last set; the native setter and an input event make it see this as typed text.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, words);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.focus();
    // The first blank is selected, brackets included, so the next keystroke replaces it.
    const blank = firstJobBlank(words);
    box.setSelectionRange(blank ? blank.start : words.length, blank ? blank.end : words.length);
  }
  return <div className="job-example-chips" role="group" aria-labelledby={`${textareaId}-examples`}>
    <p className="bare-helper" id={`${textareaId}-examples`}>{JOB_EXAMPLES_TITLE}</p>
    <ul>
      {JOB_EXAMPLES.map(example => <li key={example.key}>
        <button type="button" onClick={() => fill(example.starter)}>
          <JobExampleIconFor icon={example.icon} size={16} />{example.title}
        </button>
      </li>)}
    </ul>
  </div>;
}
