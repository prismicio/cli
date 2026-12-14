export const ALLOWED_MCP_TOOLS = [
	"list_repositories",
	"get_field_shapes",
	"list_releases",
	"create_release",
	"create_document",
	"search_documents",
	"get_document",
	"update_documents",
	"replace_document",
	"present_release",
	"publish_release",
	"delete_releases",
];

export const MCP_TOOLS_REQUIRING_CONFIRMATION = ["publish_release", "delete_releases"];
