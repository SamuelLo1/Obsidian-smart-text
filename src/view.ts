import { ItemView, WorkspaceLeaf, Setting } from 'obsidian';

export const VIEW_TYPE_SIDEBAR = 'my-custom-sidebar-view';

const enum SearchType {
  fullDocSearch = 'full-doc-search',
  docChunkSearch = 'doc-chunk-search',
  headingSearch = 'heading-search'
}

export interface DocInfo {
  title: string;
  content: string;
  headings: string[]; 
}

export class CustomSidebarView extends ItemView {
  private selectedSearch : string = SearchType.fullDocSearch
  private docInfo: DocInfo;

  constructor(leaf: WorkspaceLeaf, docInfo: DocInfo ) {
    super(leaf);
    this.docInfo = docInfo;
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
    container.createEl('h4', { text: 'Sidebar Title' });
    // dropdown component
    new Setting(container)
      .setName('Search Type')
      .setDesc('Select the type of semantic search to perform')
      .addDropdown(dropdown => {
        dropdown.addOption(SearchType.fullDocSearch, 'Full Document Search');
        dropdown.addOption(SearchType.docChunkSearch, 'Document Chunk Search');
        dropdown.addOption(SearchType.headingSearch, 'Heading Search');
        dropdown.setValue(this.selectedSearch);
        dropdown.onChange(value => {
          this.selectedSearch = value;
        });
      });

    new Setting(container).addButton(btn =>
      btn
        .setButtonText("Run Action")
        .setCta()
        .onClick(async () => {
          await this.handleAction();
        })
    );
    
    /*
      TODO: Take in documents 
      - should make a call to the semantic search API and return the results here to display on the sidebar
      - should update the sidebar view with search results
    */ 

    // Add inputs, buttons, or interactive elements to `container` here
  }

  async onClose() {
    // Clean up event listeners or DOM elements if needed
  }

  async handleAction() {

  }
}
