// Which sessions are projects, for page code outside React and for Pi's own parts this plugin draws in projects only:
// a tool's card is asked about a call without a hook, a sender line isn't told its session. The page hold
// (`thread-lines.tsx`) keeps it.

import { useSyncExternalStore } from "react";
import type { ProjectIcon } from "../shared/icons.ts";

/** Each project's session, with its icon once it has one. */
let known: ReadonlyMap<string, ProjectIcon | undefined> = new Map();
const listeners = new Set<() => void>();

export function setKnownProjects(sessions: ReadonlyMap<string, ProjectIcon | undefined>): void {
	const same = ([session, icon]: readonly [string, ProjectIcon | undefined]) => {
		const before = known.get(session);
		return known.has(session) && before?.name === icon?.name && before?.color === icon?.color;
	};
	if (sessions.size === known.size && [...sessions].every(same)) return;
	known = sessions;
	for (const listener of listeners) listener();
}

/** Sessions this page is making a project of in one of Pi's own sheets, which don't say when it is made. */
const expected = new Set<string>();

/** Has the page hold list `session` under Projects once it is a project; `false`: not after all. */
export function expectProject(session: string, expects: boolean): void {
	if (expects) expected.add(session);
	else expected.delete(session);
}

/** Those of `sessions` that were expected, each once. */
export const takeExpected = (sessions: readonly string[]): readonly string[] =>
	sessions.filter((session) => expected.delete(session));

/** Whether `session` is known to be a project now. */
export const isKnownProject = (session: string): boolean => known.has(session);

/** The sessions known to be projects now: another map once one comes, goes or changes its icon. */
export const useKnownProjects = () => useSyncExternalStore(subscribe, () => known);

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
