import { readFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'

const read = name => readFileSync(new URL(name, import.meta.url))

// A VSIX is a ZIP archive. The preview has no build step or runtime packages.
// Store a fixed list of small files so setup can run offline on Node 22+.
function zip(files) {
  const body = []
  const directory = []
  let offset = 0
  for (const [path, content] of Object.entries(files)) {
    const name = Buffer.from(path)
    const bytes = Buffer.from(content)
    const entry = Buffer.alloc(30)
    entry.writeUInt32LE(0x04034b50)
    entry.writeUInt16LE(20, 4)
    entry.writeUInt16LE(33, 12) // DOS date 1980-01-01
    entry.writeUInt32LE(crc32(bytes), 14)
    entry.writeUInt32LE(bytes.length, 18)
    entry.writeUInt32LE(bytes.length, 22)
    entry.writeUInt16LE(name.length, 26)
    const record = Buffer.alloc(46)
    record.writeUInt32LE(0x02014b50)
    record.writeUInt16LE(20, 4)
    entry.copy(record, 6, 4, 30)
    record.writeUInt32LE(offset, 42)
    body.push(entry, name, bytes)
    directory.push(record, name)
    offset += entry.length + name.length + bytes.length
  }
  const index = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(directory.length / 2, 8)
  end.writeUInt16LE(directory.length / 2, 10)
  end.writeUInt32LE(index.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...body, index, end])
}

export function packagePreview() {
  const json = read('package.json')
  const { name, version, publisher, displayName, description, engines } = JSON.parse(json)
  return zip({
    '[Content_Types].xml': `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="json" ContentType="application/json"/>
  <Default Extension="cjs" ContentType="application/javascript"/>
  <Default Extension="txt" ContentType="text/plain"/>
  <Default Extension="vsixmanifest" ContentType="text/xml"/>
</Types>`,
    'extension.vsixmanifest': `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="${name}" Publisher="${publisher}" Version="${version}"/>
    <DisplayName>${displayName}</DisplayName>
    <Description xml:space="preserve">${description}</Description>
    <Categories>Other</Categories>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${engines.vscode}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="ui" />
    </Properties>
    <License>extension/LICENSE.txt</License>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code" /></Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true"/>
  </Assets>
</PackageManifest>`,
    'extension/package.json': json,
    'extension/extension.cjs': read('extension.cjs'),
    'extension/bridge.cjs': read('bridge.cjs'),
    'extension/LICENSE.txt': read('../LICENSE')
  })
}
