import { describeSpecSchema, type SpecSchemaDetails } from './backend';
import { specReferenceId, specWireSources } from './apiSpecs';
import { vm } from './stores/app.svelte';

export async function describeSchemaFile(path: string, message: string, address = ''): Promise<SpecSchemaDetails> {
  if (specReferenceId(path)) {
    const values = vm.activeEnvironmentValues();
    return describeSpecSchema(path, message, address, specWireSources(vm.workspaceApiSpecs(), [path], value => vm.resolveTemplate(value, values)));
  }
  const describe = window.go?.api?.App?.DescribeKafkaSchemaFile;
  if (!describe) throw new Error('Schema files require the desktop app');
  return describe(path, message);
}
