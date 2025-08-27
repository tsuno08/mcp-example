import { completable } from "@modelcontextprotocol/sdk/server/completable.js";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { NotificationSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const server = new McpServer({
  name: "mcp-example-server",
  version: "1.0.0",
});

// Implementing the main features of MCP

// 1. Resource with Metadata and Completions
server.registerResource(
  "echo",
  new ResourceTemplate("echo://{message}", {
    list: undefined,
    complete: {
      message: (value) => {
        const suggestions = ["Hello World", "How are you?", "This is a test"];
        return suggestions.filter((s) => s.toLowerCase().startsWith(value.toLowerCase()));
      },
    },
  }),
  {
    title: "Echo Resource",
    description: "Echoes back messages as resources. Provides completion for the message.",
  },
  async (uri, { message }) => ({
    contents: [
      {
        uri: uri.href,
        text: `Resource echo: ${message}`,
      },
    ],
  }),
);

// 2. Tool
server.registerTool(
  "echo",
  {
    title: "Echo Tool",
    description: "Echoes back the provided message",
    inputSchema: { message: z.string() },
  },
  async ({ message }) => ({
    content: [{ type: "text", text: `Tool echo: ${message}` }],
  }),
);

// 3. Prompt with Metadata and Completions
server.registerPrompt(
  "echo",
  {
    title: "Echo Prompt",
    description: "Creates a prompt to process a message. Provides completion for the message.",
    argsSchema: {
      message: completable(z.string(), (value) => {
        const suggestions = ["Analyze this code", "Summarize this text", "Translate to Japanese"];
        return suggestions.filter((s) => s.toLowerCase().startsWith(value.toLowerCase()));
      }),
    },
  },
  ({ message }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Please process this message: ${message}`,
        },
      },
    ],
  }),
);

// 4. Elicitation Example Tool
server.registerTool(
  "interactive-echo",
  {
    title: "Interactive Echo",
    description: "Asks for a prefix via elicitation and then echoes a message.",
    inputSchema: { message: z.string() },
  },
  async ({ message }) => {
    const result = await server.server.elicitInput({
      message: "Please provide a prefix for the echo message.",
      requestedSchema: {
        type: "object",
        properties: {
          prefix: {
            type: "string",
            title: "Prefix",
            description: "The prefix to add to the message.",
          },
        },
        required: ["prefix"],
      },
    });

    if (result.action === "accept" && result.content?.prefix) {
      const prefix = result.content.prefix as string;
      return {
        content: [
          {
            type: "text",
            text: `${prefix}: ${message}`,
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: `Elicitation cancelled. Original message: ${message}`,
        },
      ],
    };
  },
);

// 5. Sampling Example Tool
server.registerTool(
  "summarize",
  {
    title: "Summarize Text",
    description: "Summarizes the provided text using the client's LLM.",
    inputSchema: {
      text: z.string().describe("Text to summarize"),
    },
  },
  async ({ text }) => {
    const response = await server.server.createMessage({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Please summarize the following text concisely:\n\n${text}`,
          },
        },
      ],
      maxTokens: 500,
    });

    return {
      content: [
        {
          type: "text",
          text: response.content.type === "text" ? response.content.text : "Unable to generate summary.",
        },
      ],
    };
  },
);

const main = async () => {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // 6. Roots Implementation
  server.server.oninitialized = async () => {
    console.log("Server initialized, checking for roots capability...");
    const clientCapabilities = server.server.getClientCapabilities();
    if (clientCapabilities?.roots) {
      console.log("Client supports roots. Listing roots...");
      try {
        const roots = await server.server.listRoots();
        console.log("Initial roots:", roots.roots);

        // Handle root changes
        server.server.setNotificationHandler(
          NotificationSchema.extend({
            method: z.literal("notifications/roots/list_changed"),
          }),
          async () => {
            console.log("Roots list changed. Re-listing roots...");
            const updatedRoots = await server.server.listRoots();
            console.log("Updated roots:", updatedRoots.roots);
          },
        );
      } catch (error) {
        console.error("Error listing roots:", error);
      }
    } else {
      console.log("Client does not support roots.");
    }
  };
};

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});
