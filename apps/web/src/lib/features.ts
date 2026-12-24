export const showcase = [
  { shot: 'git', name: 'Git workspaces', text: 'Requests are YAML files next to your code. Review, commit and push them from the app.', link: 'docs/guides/git-workspaces/', alt: 'Git tab with a changed request shown as a YAML diff', x: 41, y: 13 },
  { shot: 'secrets', name: 'Secret managers', text: 'Link variables to Vault, 1Password, AWS, Azure and nine more. Git keeps only the reference.', link: 'docs/guides/environments/secret-managers/', alt: 'Production environment with four variables linked to secret managers', x: 35, y: 32 },
  { shot: 'capture', name: 'Capture proxy', text: 'Record what your browser or phone sends, then save any call as a request.', link: 'docs/guides/capture-proxy/', alt: 'Capture proxy with recorded calls and the response of one of them', x: 5, y: 36 },
  { shot: 'mock', name: 'Mock servers', text: 'Serve saved examples on localhost while the real endpoint is being built.', link: 'docs/guides/mock-server/', alt: 'Running mock server with its routes and the requests it answered', x: 5, y: 8 },
];

export const more = [
  { name: 'API specs', text: 'See what changed in a new OpenAPI version before you take it.', link: 'docs/guides/openapi-sync/api-specs/' },
  { name: 'Load tests', text: 'Turn saved requests into a k6 test with time and error limits.', link: 'docs/guides/load-testing/' },
  { name: 'CLI and CI', text: 'Run the same requests and tests in your pipeline.', link: 'docs/guides/cli-runner/' },
  { name: 'AI requests', text: 'Prompt OpenAI, Anthropic or Ollama and test the answer.', link: 'docs/guides/request-types/ai/#ai' },
  { name: 'Agent mode', text: 'An optional agent runs requests and explains failures. You approve every change.', link: 'agent/' },
  { name: 'Kurlo MCP', text: 'Claude Code, Codex and Cursor can run your saved requests without seeing your tokens.', link: 'mcp/' },
];
