import { defineConfig } from "tsdown";

const PROD = process.env.MODE === "production";

export default defineConfig({
	entry: {
		index: "./src/index.ts",
		"mcp-server": "./src/agent/server.ts",
		"subprocesses/sendSegmentEvents": "./src/subprocesses/sendSegmentEvents.ts",
		"subprocesses/updateVersionState": "./src/subprocesses/updateVersionState.ts",
	},
	format: "esm",
	platform: "node",
	minify: true,
	dts: false,
	envPrefix: "PRISMIC_",
	define: {
		"process.env.PROD": JSON.stringify(String(PROD)),
	},
});
