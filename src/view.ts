import { ItemView, WorkspaceLeaf, Setting } from 'obsidian';
import { semanticSearch } from './search/search';

export const VIEW_TYPE_SIDEBAR = 'my-custom-sidebar-view';
export const HOVER_LINK_SOURCE = 'obsidian-smart-text';

export class CustomSidebarView extends ItemView {
  private query = '';
  private resultsEl: HTMLElement | null = null;
  private isSearching = false;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_SIDEBAR;
  }

  getDisplayText(): string {
    return 'My Sidebar';
  }

  getIcon(): string {
    return 'search'; // Any Lucide icon name supported by Obsidian
  }

  async onOpen() {
    const container = this.contentEl;
    container.empty();
    container.createEl('h4', { text: 'Semantic search' });

    new Setting(container)
      .setName('Query')
      .addText(text => {
        text.setPlaceholder('Search your vault');
        text.onChange(value => {
          this.query = value;
        });
      });

    this.resultsEl = container.createDiv({ cls: 'semantic-search-results' });

    new Setting(container).addButton(btn =>
      btn
        .setButtonText("Search")
        .setCta()
        .onClick(async () => {
          await this.handleAction();
        })
    );

  }

  async onClose() {
    // Clean up event listeners or DOM elements if needed
  }

  async handleAction() {
    const resultsEl = this.resultsEl;
    const query = this.query.trim();
    if (!resultsEl || this.isSearching) {
      return;
    }

    resultsEl.empty();
    if (!query) {
      resultsEl.createEl('p', { text: 'Enter a search query.' });
      return;
    }

    this.isSearching = true;
    resultsEl.createEl('p', { text: 'Searching...' });

    try {
      const files = this.app.vault.getMarkdownFiles();
      const documents = await Promise.all(
        files.map(async (file, id) => ({
          id,
          path: file.path,
          basename: file.basename,
          content: await this.app.vault.cachedRead(file),
        })),
      );
      const results = (await semanticSearch(query, documents))
        .filter(result => result.score > 0.5);

      resultsEl.empty();
      if (results.length === 0) {
        resultsEl.createEl('p', { text: 'No matches above 0.5 similarity.' });
        return;
      }

      for (const result of results) {
        const file = files.find(candidate => candidate.path === result.path);
        if (!file) {
          continue;
        }

        const resultButton = resultsEl.createEl('button', {
          cls: 'semantic-search-result',
          attr: { type: 'button' },
        });
        resultButton.createSpan({
          cls: 'semantic-search-result-title',
          text: result.basename,
        });
        resultButton.createSpan({
          cls: 'semantic-search-result-path',
          text: result.path,
        });
        resultButton.createSpan({
          cls: 'semantic-search-result-score',
          text: `Similarity: ${result.score.toFixed(2)}`,
        });
        resultButton.addEventListener('mouseenter', event => {
          this.app.workspace.trigger('hover-link', {
            event,
            source: HOVER_LINK_SOURCE,
            hoverParent: this,
            targetEl: resultButton,
            linktext: file.path,
            sourcePath: this.app.workspace.getActiveFile()?.path ?? '',
          });
        });
        resultButton.addEventListener('click', () => {
          void this.app.workspace.getLeaf(true).openFile(file);
        });
      }
    } catch (error) {
      resultsEl.empty();
      const message = error instanceof Error ? error.message : String(error);
      resultsEl.createEl('p', { text: `Search failed: ${message}` });
    } finally {
      this.isSearching = false;
    }
  }
}
