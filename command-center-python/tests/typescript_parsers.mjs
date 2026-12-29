// Reads [{ contract, payload }] and answers with what the SDK's own parsers say of each payload,
// and with requests the SDK builds, for the Python models to read.
import {
  buildAllMatchingBulkSelection,
  buildExplicitBulkSelection,
  parseBulkActionDiscovery,
  parseBulkActionPreflight,
  parseCollectionControls,
  parseResourceDiscovery,
} from "../../command-center-sdk/dist/resource/index.js";
import {
  parseTutorialProgress,
  parseTutorialStepAction,
} from "../../command-center-sdk/dist/guide/index.js";

const parsers = {
  "command-center.resource_collection@v1": (payload) => {
    if (payload.controls !== undefined) parseCollectionControls(payload.controls);
    if (payload.bulkActions !== undefined) parseBulkActionDiscovery({ actions: payload.bulkActions });
  },
  "command-center.resource_discovery@v1": parseResourceDiscovery,
  "command-center.bulk_action_discovery@v1": parseBulkActionDiscovery,
  "command-center.bulk_action_preflight@v1": parseBulkActionPreflight,
  "command-center.tutorial_progress@v1": parseTutorialProgress,
  "command-center.tutorial_step_action@v1": parseTutorialStepAction,
};

let input = "";
for await (const chunk of process.stdin) input += chunk;

const errors = JSON.parse(input).map(({ contract, payload }) => {
  try {
    parsers[contract](payload);
    return null;
  } catch (error) {
    return String(error.message);
  }
});

const requests = [
  buildExplicitBulkSelection(["one", " two ", 3, 4.5]),
  buildAllMatchingBulkSelection({ filters: {} }),
  buildAllMatchingBulkSelection({ search: " text ", filters: { status: ["open"], active: true } }),
].map((selection) => ({ selection, options: { cascade: false } }));

process.stdout.write(JSON.stringify({ errors, requests }));
