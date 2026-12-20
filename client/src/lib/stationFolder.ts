/**
 * The Fullshift Station folder (owner, 2026-12-20): a small public folder a deployment company's own AI agent reads, on the
 * computer next to its robot, to get the station ready for a job, check each attempt and keep the count. This website does
 * not run it and hears nothing from it: the company brings a shift report or a station file here itself.
 */
export const STATION_FOLDER_URL = "https://github.com/ognjhunt/fullshift-station";
/** Its guide for someone who has never used an AI agent. */
export const STATION_FOLDER_GUIDE_URL = `${STATION_FOLDER_URL}/blob/main/START-HERE.md`;
export const STATION_FOLDER_LABEL = "Fullshift Station folder";
export const STATION_SETUP_HEADING = "Set up your station";
/** What a company says to its agent to begin, word for word as the folder's own front page has it. */
export const STATION_SETUP_SENTENCE = `Get the Fullshift Station folder from ${STATION_FOLDER_URL}, read its AGENTS.md, and walk me through setting up my station.`;
