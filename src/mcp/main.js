import { fromJsonSchema, McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { convert } from './convert.js';

const TOOL = {
    title: 'Convert an article',
    description: `Converts an article between Markdown, HTML, Medium and DEV (dev.to). Give one source: a file, a link or text. It may be a blog post, a web page, a DEV post, a Medium story or a file from a Medium export.
Returns the converted article, then a list of what is left to do by hand, such as images that have to be uploaded. Nothing is published and no file is written.`,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: fromJsonSchema({
        type: 'object',
        properties: {
            to: {
                type: 'string', enum: ['markdown', 'dev', 'medium', 'html'],
                description: 'markdown: clean Markdown with front matter. dev: a post for DEV’s basic Markdown editor or its API, as an unpublished draft. medium: HTML with only what Medium’s editor keeps, such as lists instead of tables. html: plain tags without classes or styles.',
            },
            file: { type: 'string', description: 'Path of a Markdown, HTML or text file. An absolute path is safest.' },
            link: { type: 'string', description: 'Link to a web page, a DEV post, a Medium story, or a Markdown file on GitHub, GitLab or Codeberg.' },
            text: { type: 'string', description: 'The article itself, as Markdown or as a whole HTML page.' },
        },
        required: ['to'],
        additionalProperties: false,
    }),
};

const list = (heading, items) => items.length ? [`${heading}:`, ...items.map(({ title, text }) => `- ${title}${text ? `. ${text}` : ''}`)] : [];

function notes({ title, tasks, looks }, { to, link }) {
    const lines = [`Title: ${title}`, ...list('Left to do by hand', tasks), ...list('Worth a look', looks)];
    if (to === 'medium') lines.push(`Medium takes a story as copied rich text and shows pasted HTML source as plain text. To copy it that way, run "npx crosspostrophe", open http://localhost:8217/${link ? '#' + link : ' and drop the file there'}, and press "Copy for Medium".`);
    return lines.join('\n');
}

/** Serves the converter to an AI assistant over standard input and output. */
export function start({ version, links, localLinks }) {
    const handle = serveStdio(() => {
        const server = new McpServer({ name: 'crosspostrophe', version });
        server.registerTool('convert_article', TOOL, async (input, context) => {
            try {
                const result = await convert(input, { signal: context.mcpReq.signal, links, localLinks });
                return { content: [{ type: 'text', text: result.output }, { type: 'text', text: notes(result, input) }] };
            } catch (error) {
                return { isError: true, content: [{ type: 'text', text: error.message }] };
            }
        });
        return server;
    }, { onerror: error => console.error(`crosspostrophe: ${error.message}`) });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => handle.close().finally(() => process.exit(0)));
}
