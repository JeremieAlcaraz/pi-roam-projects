// The tool that makes a project from any session, as + next to Projects does: a session where it is asked, and the
// project in it. It is the one tool here that needs no project around it. The person's page puts the project under
// Projects once (`thread-lines.tsx`): agents can't set a person's marks.

import {
	agentTool,
	type Context,
	forbidden,
	obj,
	opt,
	SessionId,
	sessionOf,
	str,
	ThingId,
	TypedPath,
	Workspace,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type conversationKey, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	MAKER_NOTE,
	makeAsAgents,
	makeWorkspaceAsAgents,
	type SessionObjects,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ProjectKind } from "../../contract.ts";
import { ProjectIcon } from "../shared/icons.ts";

/** Makes a session at a place and a project in it. */
export function makeProjectTool(
	here: SessionObjects["here"],
	machineOf: (conversation: Parameters<typeof conversationKey>[0]) => MachineId | undefined,
) {
	return defineTool({
		name: "make",
		description:
			`Makes a project with threads in a place (${WORKSPACE_FROM}): a new session whose agent orchestrates, listed ` +
			"under Projects in the person's sidebar. Only when the person asked for one. `folder` is the full path it " +
			"works in, on `machine` (a row's `thing` from " +
			`${agentTool(Workspace.name, "things")}({ kind: "pi__environments__machine" }); the one you work on when left ` +
			"out). `icon` is shown before its name: choose the drawing and color that fit the name best. `model` left out " +
			"follows the nearest session defaults. Needs Editor at the place. Its agent waits for " +
			`a first message. Answers \`{ session, project }\`. ${MAKER_NOTE}`,
		parameters: obj({
			workspace: WorkspaceId,
			name: str({ min: 1, max: 200 }),
			folder: TypedPath,
			icon: ProjectIcon,
			machine: opt(MachineId),
			model: opt(ModelChoice),
		}),
		structuredOutputSchema: obj({ session: SessionId, project: ThingId }),
		execute: async (
			{ workspace, name, folder, icon, machine: asked, model },
			{ conversationId },
			context: Context,
		) => {
			const machine = asked ?? machineOf(conversationId);
			if (machine === undefined) throw forbidden("projects: you work on no machine: give the project's `machine`");
			const input = {
				location: { kind: "folder" as const, location: { machine, folder } },
				...(model === undefined ? {} : { model }),
			};
			const session = await chord(
				(ctx) => makeWorkspaceAsAgents(here, workspace, SessionWorkspace, { name, input }, ctx),
				context,
			);
			try {
				const project = await chord(
					(ctx) => makeAsAgents(here, session, ProjectKind, { name, input: { icon } }, ctx),
					context,
				);
				return answered({ session: sessionOf(session), project });
			} catch (error) {
				// Two commits: say what the first one left, so that it isn't made twice.
				throw new Error(`projects: session ${session} was made, but no project in it: ${String(error)}`, {
					cause: error,
				});
			}
		},
	});
}
