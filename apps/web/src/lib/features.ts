export const features = [
  { visual: 'yaml', name: 'Git workspaces', title: 'Lives in your repo.', text: 'Every request is a readable YAML file next to your code. Branch, commit, pull and push from the app. Secrets stay on your machine as placeholders.', link: 'docs/guides/git-workspaces/', plate: 'b', wide: true },
  { visual: 'secrets', name: 'Secret managers', title: 'Secrets stay in the vault.', text: 'Thirteen providers, including Vault, 1Password, AWS and Azure. Git keeps only the reference.', link: 'docs/guides/environments/secret-managers/', plate: 'a' },
  { visual: 'mock', name: 'Mock server', title: 'Mock it before it exists.', text: 'Serve saved examples on localhost while the real endpoint is being built. No quota.', link: 'docs/guides/mock-server/', plate: 'a' },
  { visual: 'specs', name: 'API specs', title: 'Know when the contract moves.', text: 'Pin the OpenAPI specs you depend on. See what changed in a new version before you take it.', link: 'docs/guides/openapi-sync/api-specs/', plate: 'd' },
  { visual: 'capture', name: 'Capture proxy', title: 'Catch the real traffic.', text: 'Record what your browser or phone sends. Swap a response, or save the call as a request.', link: 'docs/guides/capture-proxy/', plate: 'b' },
  { visual: 'load', name: 'Load tests', title: 'Find your API’s limits.', text: 'Turn saved requests into a k6 load test with limits for response time and failures.', link: 'docs/guides/load-testing/', plate: 'c' },
  { visual: 'ai', name: 'AI requests', title: 'Test model APIs, too.', text: 'Send a prompt to OpenAI, Anthropic or Ollama. See tool calls and tokens, and test the answer.', link: 'docs/guides/request-types/ai/#ai', plate: 'd' },
  { visual: 'agent', name: 'Agent mode', title: 'Ask, if you want to.', text: 'An optional agent runs requests and explains failures. Every change waits for your Apply.', link: 'agent/', plate: 'a' },
  { visual: 'terminal', name: 'Kurlo MCP', title: 'Or from your terminal.', text: 'kurlo mcp gives Claude Code, Codex and Cursor your saved requests, never your tokens.', link: 'mcp/', plate: 'c' },
  { visual: 'ci', name: 'CLI and CI', title: 'Same tests in CI.', text: 'kurlo run sends the same requests with the same scripts in your pipeline. A failing test fails the build. JUnit and JSON reports included.', link: 'docs/guides/cli-runner/', plate: 'd', wide: true },
];
