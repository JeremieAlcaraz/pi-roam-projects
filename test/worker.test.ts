// A project's agents on a real worker with a faux model: the orchestrator gets its prompt with the goal, and a
// conversation's note reaches the project.
import assert from "node:assert/strict";
import { mkdtemp, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	PI_WORKSPACE,
	SelectionList,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { type ProjectId, ProjectKind, Projects } from "../contract.ts";
import { pluginCopy } from "./plugin-copy.ts";

let t: TestServer;
let h: TestHarness;
let copy: Awaited<ReturnType<typeof pluginCopy>>;
beforeEach(async () => {
	copy = await pluginCopy();
	t = await testServer({ plugins: [copy.dir, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [copy.dir], settings: "agent thing" }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await copy?.remove();
	}
});

const script = (code: string) => fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" });

it("tells the orchestrator its role and goal, and takes a note", async () => {
	const principal = await owner(t, context);
	const asOwner = <V>(work: Parameters<typeof t.host.root<V>>[0]) => t.host.root(work, context, { principal });
	const thing = await asOwner(async (ctx) => {
		const here = await ctx.get(Workspace, { workspace: h.workspace });
		return (await here.makeThing!({ kind: ProjectKind.name, name: "Films", input: {} }, ctx)).thing;
	});
	await asOwner(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: h.workspace, kind: ProjectKind.name, from: "" });
		const row = (await until(list.list, ({ rows }) => rows.length > 0, within("the row", ctx))).rows[0]!;
		const project = await ctx.get(ProjectKind.contract, { workspace: h.workspace, thing: idOf(ProjectKind, row)! });
		await project.setGoal!({ goal: "Make five films" }, ctx);
	});
	await h.held(thing, ({ ref }) => (ref as { goal?: { value: string } }).goal?.value === "Make five films", context);
	h.respond([fauxAssistantMessage([fauxText("Hello.")])]);
	await h.ask("Hi", context);
	const section = h.sections().get("project") ?? "";
	assert.match(section, /you are its orchestrator/);
	assert.match(section, /Make five films/);
	assert.match(section, /until the person ticks that machine in the project's Machines tab/);

	// Asked for an icon until it has one, which the project's row then shows.
	assert.match(section, /no icon[\s\S]*set_icon/);
	h.respond([
		script('return await tools.benv__projects__project__set_icon({ name: "movie", color: "red" });'),
		fauxAssistantMessage([fauxText("Hello.")]),
	]);
	assert.equal((await h.ask("Go on.", context)).status, "done");
	await h.held(
		thing,
		({ ref }) => (ref as { icon?: { value: readonly { name: string }[] } }).icon?.value[0]?.name === "movie",
		context,
	);
	h.respond([fauxAssistantMessage([fauxText("Hello.")])]);
	await h.ask("Hi again", context);
	assert.doesNotMatch(h.sections().get("project") ?? "", /no icon/);
	await asOwner(async (ctx) => {
		const list = await ctx.get(SelectionList, {
			screen: "test",
			selection: Projects.name,
			workspace: h.workspace,
		});
		const watch = await list.list.watch(ctx);
		await watch.stop();
		assert.deepEqual(watch.value.rows[0]?.summary, { byAgents: false, icon: { name: "movie", color: "red" } });
	});

	// The test worker has no subagents plugin, so the note is the main conversation's own.
	h.respond([
		script('return await tools.benv__projects__project__note({ line: "First cut is ready" });'),
		fauxAssistantMessage([fauxText("Noted.")]),
	]);
	assert.equal((await h.ask("Note it.", context)).status, "done");
	await asOwner(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: h.workspace, kind: ProjectKind.name, from: "" });
		const row = (await until(list.list, ({ rows }) => rows.length > 0, within("the row", ctx))).rows[0]!;
		const project = await ctx.get(ProjectKind.contract, { workspace: h.workspace, thing: idOf(ProjectKind, row)! });
		const notes = await until(project.notes!, (all) => Object.keys(all).length > 0, within("the note", ctx));
		assert.deepEqual(
			Object.values(notes).map(({ line }) => line),
			["First cut is ready"],
		);
	});

	// Steps, then how many are done, each alone: the line stays.
	h.respond([
		script(
			'const note = tools.benv__projects__project__note; const refused = await note({ status: "ready" }).then(() => "", String); await note({ steps: ["Cut it", "Share it"] }); await note({ done: 1 }); return refused;',
		),
		fauxAssistantMessage([fauxText("Noted.")]),
	]);
	assert.equal((await h.ask("Plan it.", context)).status, "done");
	await asOwner(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: h.workspace, kind: ProjectKind.name, from: "" });
		const row = (await until(list.list, ({ rows }) => rows.length > 0, within("the row", ctx))).rows[0]!;
		const project = await ctx.get(ProjectKind.contract, { workspace: h.workspace, thing: idOf(ProjectKind, row)! });
		const plans = await until(project.plans!, (all) => Object.values(all)[0]?.done === 1, within("the plan", ctx));
		assert.deepEqual(Object.values(plans), [{ steps: ["Cut it", "Share it"], done: 1 }]);
		assert.equal(Object.values(project.notes!.value)[0]?.line, "First cut is ready");
	});
	assert.deepEqual(h.errors, []);
});

it("works with a session's first project where it has two, and with none from above it", async () => {
	const principal = await owner(t, context);
	const asOwner = <V>(work: Parameters<typeof t.host.root<V>>[0]) => t.host.root(work, context, { principal });
	const make = (workspace: string, name: string, goal: string) =>
		asOwner(async (ctx) => {
			const place = await ctx.get(Workspace, { workspace: workspace as WorkspaceId });
			const { thing } = await place.makeThing!({ kind: ProjectKind.name, name, input: {} }, ctx);
			const at = place.info.value.workspace;
			await (await ctx.get(ProjectKind.contract, { workspace: at, thing: thing as ProjectId })).setGoal!(
				{ goal },
				ctx,
			);
			return thing;
		});
	const section = async () => {
		h.respond([fauxAssistantMessage([fauxText("Hello.")])]);
		await h.ask("Hi", context);
		return h.sections().get("project") ?? "";
	};
	const goalIs = (goal: string) => (held: { readonly ref: object }) =>
		(held.ref as { goal?: { value: string } }).goal?.value === goal;
	// One living in Pi reaches every session below, and makes none of them a project.
	const stray = await make(PI_WORKSPACE, "Stray", "Stray goal");
	await h.held(stray, goalIs("Stray goal"), context);
	assert.equal(await section(), "");
	await asOwner(async (ctx) => {
		await (await ctx.get(Workspace, { workspace: PI_WORKSPACE })).removeThing!({ thing: stray }, ctx);
	});

	const first = await make(h.workspace, "First", "First goal");
	await h.held(first, goalIs("First goal"), context);
	assert.match(await section(), /First goal/);
	await assert.rejects(make(h.workspace, "Second", "Second goal"), /a project already/);
	// One can still be moved in: the first stays what its agents work with, and both stay there.
	const second = await make(PI_WORKSPACE, "Second", "Second goal");
	await asOwner(async (ctx) => {
		const from = (await ctx.get(Workspace, { workspace: PI_WORKSPACE })).info.value.workspace;
		await (await ctx.get(Workspace, { workspace: h.workspace })).moveThing!({ thing: second, from }, ctx);
	});
	await h.held(second, (held) => held.depth === 0 && goalIs("Second goal")(held), context);
	h.respond([
		script('return await tools.benv__projects__project__remember({ line: "Kept in the first" });'),
		fauxAssistantMessage([fauxText("Noted.")]),
	]);
	assert.equal((await h.ask("Remember it.", context)).status, "done");
	const now = await section();
	assert.match(now, /First goal[\s\S]*Kept in the first/);
	assert.doesNotMatch(now, /Second goal/);
	assert.deepEqual(h.errors, []);
});

it("makes a project from a session that is none, where its agents may", async () => {
	const principal = await owner(t, context);
	const asOwner = <V>(work: Parameters<typeof t.host.root<V>>[0]) => t.host.root(work, context, { principal });
	const pi = await asOwner(
		async (ctx) => (await ctx.get(Workspace, { workspace: PI_WORKSPACE })).info.value.workspace,
	);
	const folder = await realpath(await mkdtemp(join(tmpdir(), "pi-projects-made-")));
	const machine = await asOwner(async (ctx) => (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value);
	const make = `const made = await tools.benv__projects__project__make(${JSON.stringify({ workspace: pi, name: "Lab", folder, machine, icon: { name: "science", color: "violet" } })}).then((is) => is, (error) => ({ error: String(error) })); return made;`;
	const ask = async () => {
		h.respond([script(make), fauxAssistantMessage([fauxText("Done.")])]);
		assert.equal((await h.ask("Make it.", context)).status, "done");
		return h.results().at(-1)!.text;
	};
	const projects = () =>
		asOwner(async (ctx) => {
			const list = await ctx.get(SelectionList, {
				screen: "test",
				selection: Projects.name,
				workspace: pi,
			});
			const watch = await list.list.watch(ctx);
			await watch.stop();
			return watch.value.rows;
		});
	// No role there: refused, and nothing is left behind.
	assert.match(await ask(), /error/);
	assert.deepEqual(await projects(), []);
	await asOwner(async (ctx) => {
		const place = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
		await place.setRole!({ party: { kind: "agent", session: sessionOf(h.workspace) }, role: "editor" }, ctx);
	});
	const text = await ask();
	assert.doesNotMatch(text, /error/, text);
	const [row] = await projects();
	assert.equal(row?.name, "Lab");
	assert.deepEqual(row?.summary, { byAgents: true, icon: { name: "science", color: "violet" } });
	assert.notEqual(row?.parent, h.workspace);
	assert.match(text, new RegExp(row!.parent));
});
