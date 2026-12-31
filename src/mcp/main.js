import { fromJsonSchema, McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { convert } from './convert.js';
import { createPages } from './page.js';

const TOOL = {
    title: 'Convert an article',
    description: `Converts an article between Markdown, HTML, Medium and DEV (dev.to). Give one source: a file, a link or text. It may be a blog post, a web page, a DEV post, a Medium story or a file from a Medium export.
Returns the converted article, then what was rewritten and what is left to do by hand, such as images that have to be uploaded. For Medium it also returns a link that opens the article on this computer, ready to copy. Nothing is published and no file is written.`,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: fromJsonSchema({
        type: 'object',
        properties: {
            to: {
                type: 'string', enum: ['markdown', 'dev', 'medium', 'html'],
                description: 'markdown: clean Markdown with front matter. dev: a post for DEV’s editor or its API, as an unpublished draft. medium: HTML with only what Medium’s editor keeps, such as lists instead of tables. html: plain tags without classes or styles.',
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

function notes({ title, changes, tasks, looks }, { to, link }, page) {
    const lines = [`Title: ${title}`, ...(changes.length ? [`Rewritten, because ${to === 'medium' ? 'Medium' : to === 'dev' ? 'DEV' : 'HTML'} has no other way: ${changes.join(', ')}`] : []), ...list('Left to do by hand', tasks), ...list('Worth a look', looks)];
    if (to === 'medium') {
        const byHand = tasks.filter(task => task.fix?.image).length;
        if (page && byHand) lines.push(`The page has a button beside ${byHand === 1 ? 'that image' : 'each of those images'} that copies it as PNG, so nobody has to convert it.`);
        const way = page ? `open ${page}` : `run "npx crosspostrophe", open http://localhost:8217/${link ? '#' + link : ' and drop the file there'}`;
        lines.push(`Medium takes a story only as copied rich text and shows pasted HTML source as plain text. To post this one, ${way}, press "Copy for Medium", then click into the title of a new Medium story and paste.${page ? ' Give the person this link. It works in a browser on this computer while this assistant is running.' : ''}`);
    }
    return lines.join('\n');
}

/** Serves the converter to an AI assistant over standard input and output. */
export function start({ version, links, localLinks, directory }) {
    const showPage = createPages({ directory, links, localLinks });
    const handle = serveStdio(() => {
        const server = new McpServer({ name: 'crosspostrophe', version });
        server.registerTool('convert_article', TOOL, async (input, context) => {
            try {
                const result = await convert(input, { signal: context.mcpReq.signal, links, localLinks });
                // Without a page the answer still tells another way.
                const page = input.to === 'medium' ? await showPage({ ...result.read, to: input.to }).catch(error => { console.error(`crosspostrophe: ${error.message}`); }) : undefined;
                return { content: [{ type: 'text', text: result.output }, { type: 'text', text: notes(result, input, page) }] };
            } catch (error) {
                return { isError: true, content: [{ type: 'text', text: error.message }] };
            }
        });
        return server;
    }, { onerror: error => console.error(`crosspostrophe: ${error.message}`) });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => handle.close().finally(() => process.exit(0)));
}
