# MCP Example Server Usage Guide

このドキュメントでは、`mcp-example-server`で実装されている各機能の使い方について説明します。

## 1. リソース (Resources)
リソースは、LLMにデータを提供するための機能です。
このサーバーでは、`echo`リソースが実装されています。`echo://<message>`の形式でアクセスすると、メッセージをそのまま返します。

**`echo://{message}`という表現について**
これはMCPの**リソーステンプレート**という仕組みです。`{message}`の部分はパラメータとなり、クライアントがリソースを要求する際に具体的な値に置き換えられます。これにより、URIで渡されたパラメータに応じて内容が変わる動的なリソースを単一の定義で実現できます。例えば、クライアントが`echo://こんにちは`とリクエストすれば「こんにちは」という内容を、`echo://さようなら`とリクエストすれば「さようなら」という内容を返します。`echo://`の部分はこのリソースの種類を識別するための「スキーム」です。

**JSON-RPCリクエストの例 (クライアント → サーバー):**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "resources/read",
  "params": {
    "uri": "echo://Hello World"
  }
}
```

**コード例:**
```typescript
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
```

## 2. ツール (Tools)
ツールは、LLMが特定のアクションを実行するための機能です。
このサーバーでは、3つのツールが実装されています。
- `echo`: 指定されたメッセージを返します。
- `interactive-echo`: ユーザーに追加情報を求めてからメッセージを返します。
- `summarize`: クライアントのLLMを使ってテキストを要約します。

**JSON-RPCリクエストの例 (クライアント → サーバー):**
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "echo",
    "arguments": {
      "message": "Hello from the tool!"
    }
  }
}
```

**コード例 (`echo`):**
```typescript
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
```

## 3. プロンプト (Prompts)
プロンプトは、LLMとの対話のテンプレートです。
このサーバーでは、`echo`プロンプトが実装されています。

**JSON-RPCリクエストの例 (クライアント → サーバー):**
```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "prompts/get",
  "params": {
    "name": "echo",
    "arguments": {
      "message": "This is a prompt test."
    }
  }
}
```

**コード例:**
```typescript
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
```

## 4. 入力補完 (Completions)
リソースやプロンプトの引数入力を補助する機能です。
`echo`リソースと`echo`プロンプトの両方で、メッセージの入力候補が提供されます。

**JSON-RPCリクエストの例 (クライアント → サーバー):**
```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "method": "prompts/complete",
  "params": {
    "ref": {
      "name": "echo"
    },
    "argument": {
      "name": "message",
      "value": "Analyze"
    }
  }
}
```

**コード例 (プロンプト):**
```typescript
    argsSchema: {
      message: completable(z.string(), (value) => {
        const suggestions = ["Analyze this code", "Summarize this text", "Translate to Japanese"];
        return suggestions.filter((s) => s.toLowerCase().startsWith(value.toLowerCase()));
      }),
    },
```

## 5. メタデータ (Metadata)
各機能には、`title`や`description`といったメタデータを付与できます。これにより、クライアント側で機能を分かりやすく表示できます。

**コード例:**
```typescript
  {
    title: "Echo Resource",
    description: "Echoes back messages as resources. Provides completion for the message.",
  },
```

## 6. 対話的な入力要求 (Elicitation)
ツールが処理の途中でユーザーに追加情報を要求する機能です。
`interactive-echo`ツールは、この機能を使ってメッセージの接頭辞をユーザーに尋ねます。

**JSON-RPCリクエストの例 (サーバー → クライアント):**
```json
{
  "jsonrpc": "2.0",
  "id": 5,
  "method": "elicitation/request",
  "params": {
    "message": "Please provide a prefix for the echo message.",
    "requestedSchema": {
      "type": "object",
      "properties": {
        "prefix": {
          "type": "string",
          "title": "Prefix",
          "description": "The prefix to add to the message."
        }
      },
      "required": ["prefix"]
    }
  }
}
```

**コード例:**
```typescript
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
    // ...
  },
);
```

## 7. サンプリング (Sampling)
サーバーがクライアント側のLLMに処理を要求する機能です。
`summarize`ツールは、この機能を使って、与えられたテキストの要約をクライアントに依頼します。

**JSON-RPCリクエストの例 (サーバー → クライアント):**
```json
{
  "jsonrpc": "2.0",
  "id": 6,
  "method": "messages/create",
  "params": {
    "messages": [
      {
        "role": "user",
        "content": {
          "type": "text",
          "text": "Please summarize the following text concisely:\n\n<text>"
        }
      }
    ],
    "maxTokens": 500
  }
}
```

**コード例:**
```typescript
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
        }
      ],
      maxTokens: 500,
    });
    // ...
  },
);
```

## 8. ルート (Roots)
クライアントがサーバーにアクセスを許可するファイルシステムのディレクトリを定義する機能です。
サーバーは起動時にクライアントにルートのリストを要求し、そのリストが変更された際には通知を受け取ります。

**JSON-RPCリクエストの例 (サーバー → クライアント):**
```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "method": "roots/list",
  "params": {}
}
```

**コード例:**
```typescript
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
      server.server.setNotificationHandler(NotificationSchema.extend({
          method: z.literal('notifications/roots/list_changed')
      }), async () => {
        console.log("Roots list changed. Re-listing roots...");
        const updatedRoots = await server.server.listRoots();
        console.log("Updated roots:", updatedRoots.roots);
      });

    } catch (error) {
      console.error("Error listing roots:", error);
    }
  } else {
    console.log("Client does not support roots.");
  }
};
```