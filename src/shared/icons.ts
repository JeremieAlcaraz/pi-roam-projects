// A project's icon: one of these drawings and a color, chosen by an agent from the project's name. Data only: the
// drawings are the page's (`icon-paths.ts`). A project keeps its icon by these names, so none is ever taken out.

import { obj, oneOf, type Static } from "@earendil-works/pi-roam/v1";

/** The drawings, by their names in Google's Material Symbols. */
export const ICON_NAMES = [
	"article",
	"biotech",
	"bug_report",
	"build",
	"calendar_month",
	"call",
	"campaign",
	"checklist",
	"cleaning_services",
	"cloud",
	"code",
	"coffee",
	"database",
	"deployed_code",
	"eco",
	"edit_note",
	"event",
	"extension",
	"favorite",
	"fitness_center",
	"flag",
	"flight",
	"folder",
	"groups",
	"handshake",
	"handyman",
	"home",
	"language",
	"lightbulb",
	"local_cafe",
	"lock",
	"mail",
	"map",
	"markunread_mailbox",
	"medical_services",
	"menu_book",
	"monitoring",
	"movie",
	"music_note",
	"palette",
	"payments",
	"pets",
	"photo_camera",
	"psychology",
	"restaurant",
	"rocket_launch",
	"school",
	"science",
	"shield",
	"shopping_cart",
	"smart_toy",
	"sports_esports",
	"star",
	"storefront",
	"sunny",
	"terminal",
	"travel_explore",
	"wb_twilight",
	"work",
] as const;
export type IconName = (typeof ICON_NAMES)[number];

/** The colors, each the theme's own for light and dark. */
export const ICON_COLORS = ["blue", "red", "green", "violet", "teal", "amber"] as const;

/** A project's icon. */
export const ProjectIcon = obj({ name: oneOf(...ICON_NAMES), color: oneOf(...ICON_COLORS) });
export type ProjectIcon = Static<typeof ProjectIcon>;
