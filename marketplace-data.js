/* marketplace-data.js — single source of truth for Marketplace.
   Provider != product != model family != model version. Stable IDs only.
   No prices, ratings, usage or rankings are invented here: a field that
   is not verified simply does not exist, and the UI hides it. */
(function(global) {
  'use strict';
  
  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.data) return;
  
  var categories = [
    { id: 'frontier-models', label: 'FRONTIER MODELS' },
    { id: 'software', label: 'SOFTWARE' },
    { id: 'ai-models', label: 'AI MODELS' },
    { id: 'ai-agents', label: 'AI AGENTS' },
    { id: 'apis', label: 'APIs' },
    { id: 'developer-tools', label: 'DEVELOPER TOOLS' },
    { id: 'applications', label: 'APPLICATIONS' },
    { id: 'datasets', label: 'DATASETS' },
    { id: 'automation', label: 'AUTOMATION' },
    { id: 'infrastructure', label: 'INFRASTRUCTURE' },
    { id: 'extensions', label: 'EXTENSIONS' }
  ];
  
  /* kind: company | organization | creator.
     verified: only true when a representative has claimed the profile.
     Nothing here is verified yet, so the UI must never imply endorsement. */
  var providers = [
    { id: 'openai', name: 'OpenAI', initials: 'OA', hue: 162, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'apis'] },
    { id: 'anthropic', name: 'Anthropic', initials: 'AN', hue: 24, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'apis'] },
    { id: 'xai', name: 'xAI', initials: 'xA', hue: 0, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'apis'] },
    { id: 'meta', name: 'Meta', initials: 'ME', hue: 214, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models'] },
    { id: 'google', name: 'Google', initials: 'GO', hue: 45, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'apis'] },
    { id: 'mistral', name: 'Mistral AI', initials: 'MI', hue: 32, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'apis'] },
    { id: 'deepseek', name: 'DeepSeek', initials: 'DS', hue: 222, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'apis'] },
    { id: 'alibaba', name: 'Alibaba', initials: 'AL', hue: 24, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models'] },
    { id: 'microsoft', name: 'Microsoft', initials: 'MS', hue: 205, kind: 'company', verified: false, categories: ['developer-tools', 'applications', 'software'] },
    { id: 'github', name: 'GitHub', initials: 'GH', hue: 260, kind: 'company', verified: false, categories: ['developer-tools', 'ai-agents', 'software'] },
    { id: 'cursor', name: 'Cursor', initials: 'CU', hue: 230, kind: 'company', verified: false, categories: ['developer-tools', 'ai-agents', 'applications'] },
    { id: 'cognition', name: 'Cognition', initials: 'CO', hue: 190, kind: 'company', verified: false, categories: ['ai-agents'] },
    { id: 'replit', name: 'Replit', initials: 'RE', hue: 16, kind: 'company', verified: false, categories: ['ai-agents', 'developer-tools', 'applications'] },
    { id: 'stripe', name: 'Stripe', initials: 'ST', hue: 252, kind: 'company', verified: false, categories: ['apis', 'infrastructure'] },
    { id: 'figma', name: 'Figma', initials: 'FI', hue: 145, kind: 'company', verified: false, categories: ['software', 'applications'] },
    { id: 'linear', name: 'Linear', initials: 'LI', hue: 245, kind: 'company', verified: false, categories: ['software', 'applications'] },
    { id: 'notion', name: 'Notion', initials: 'NO', hue: 0, kind: 'company', verified: false, categories: ['software', 'applications'] },
    { id: 'raycast', name: 'Raycast', initials: 'RA', hue: 350, kind: 'company', verified: false, categories: ['applications', 'developer-tools'] },
    { id: 'docker', name: 'Docker', initials: 'DO', hue: 202, kind: 'company', verified: false, categories: ['developer-tools', 'infrastructure'] },
    { id: 'vercel', name: 'Vercel', initials: 'VE', hue: 0, kind: 'company', verified: false, categories: ['infrastructure', 'developer-tools'] },
    { id: 'supabase', name: 'Supabase', initials: 'SU', hue: 152, kind: 'company', verified: false, categories: ['infrastructure', 'apis', 'developer-tools'] },
    { id: 'cloudflare', name: 'Cloudflare', initials: 'CF', hue: 28, kind: 'company', verified: false, categories: ['infrastructure', 'apis'] },
    { id: 'zapier', name: 'Zapier', initials: 'ZA', hue: 18, kind: 'company', verified: false, categories: ['automation', 'apis'] },
    { id: 'make', name: 'Make', initials: 'MA', hue: 275, kind: 'company', verified: false, categories: ['automation'] },
    { id: 'n8n', name: 'n8n', initials: 'n8', hue: 340, kind: 'company', verified: false, categories: ['automation', 'developer-tools'] },
    { id: 'hugging-face', name: 'Hugging Face', initials: 'HF', hue: 42, kind: 'company', verified: false, categories: ['ai-models', 'datasets', 'software'] },
    { id: 'kaggle', name: 'Kaggle', initials: 'KA', hue: 198, kind: 'company', verified: false, categories: ['datasets'] },
    { id: 'common-crawl', name: 'Common Crawl', initials: 'CC', hue: 120, kind: 'organization', verified: false, categories: ['datasets'] },
    { id: 'gitkraken', name: 'GitKraken', initials: 'GK', hue: 168, kind: 'company', verified: false, categories: ['extensions', 'developer-tools'] },
    { id: 'prettier', name: 'Prettier', initials: 'PR', hue: 320, kind: 'creator', verified: false, categories: ['extensions', 'developer-tools'] },
    { id: 'eslint', name: 'ESLint', initials: 'ES', hue: 258, kind: 'creator', verified: false, categories: ['extensions', 'developer-tools'] },
    { id: 'blender', name: 'Blender Foundation', initials: 'BL', hue: 26, kind: 'organization', verified: false, categories: ['software', 'applications'] }
  ];
  
  /* Preview catalog: real product families, generic verified facts only.
     availability "Preview" = not yet purchasable through CDX. */
  var products = [
    { id: 'gpt', name: 'GPT', providerId: 'openai', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'OpenAI model family for text, code and reasoning.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Text and code', 'API access'], tags: ['llm', 'chat', 'reasoning', 'frontier'] },
    { id: 'claude', name: 'Claude', providerId: 'anthropic', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Anthropic model family built for reasoning, coding and long documents.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Text and code', 'API access'], tags: ['llm', 'chat', 'coding', 'frontier'] },
    { id: 'grok', name: 'Grok', providerId: 'xai', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'xAI model family for reasoning and real-time knowledge.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Text and code', 'API access'], tags: ['llm', 'chat', 'frontier'] },
    { id: 'gemini', name: 'Gemini', providerId: 'google', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Google multimodal model family across text, image, audio and code.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Multimodal', 'API access'], tags: ['llm', 'multimodal', 'frontier'] },
    { id: 'llama', name: 'Llama', providerId: 'meta', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Meta open model family you can run and build on.', pricingModel: 'Open weights', availability: 'Preview', meta: ['Open weights', 'Self-host'], tags: ['llm', 'open-source', 'open-weights', 'frontier'] },
    { id: 'mistral', name: 'Mistral', providerId: 'mistral', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Mistral AI model family, open and commercial.', pricingModel: 'Open + API', availability: 'Preview', meta: ['Open models', 'API access'], tags: ['llm', 'open-source', 'frontier'] },
    { id: 'deepseek', name: 'DeepSeek', providerId: 'deepseek', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'DeepSeek open model family focused on reasoning and code.', pricingModel: 'Open weights', availability: 'Preview', meta: ['Open weights', 'Reasoning'], tags: ['llm', 'open-source', 'open-weights', 'frontier'] },
    { id: 'qwen', name: 'Qwen', providerId: 'alibaba', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Alibaba open model family across text, code and vision.', pricingModel: 'Open weights', availability: 'Preview', meta: ['Open weights', 'Multimodal'], tags: ['llm', 'open-source', 'open-weights', 'frontier'] },
    
    { id: 'openai-api', name: 'OpenAI API', providerId: 'openai', kind: 'API', categories: ['apis'], description: 'Programmatic access to OpenAI models and tools.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Models and tools', 'Documentation'], tags: ['api', 'credits', 'llm'] },
    { id: 'claude-api', name: 'Claude API', providerId: 'anthropic', kind: 'API', categories: ['apis'], description: 'Programmatic access to Claude models.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Models', 'Documentation'], tags: ['api', 'credits', 'llm'] },
    { id: 'gemini-api', name: 'Gemini API', providerId: 'google', kind: 'API', categories: ['apis'], description: 'Programmatic access to Gemini models.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Multimodal models', 'Documentation'], tags: ['api', 'credits', 'llm'] },
    { id: 'stripe-api', name: 'Stripe API', providerId: 'stripe', kind: 'API', categories: ['apis', 'infrastructure'], description: 'Payments infrastructure for internet businesses.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Payments', 'Documentation'], tags: ['api', 'payments', 'billing'] },
    
    { id: 'github-copilot', name: 'GitHub Copilot', providerId: 'github', kind: 'AI agent', categories: ['ai-agents', 'developer-tools'], description: 'AI pair programmer inside your editor and GitHub.', pricingModel: 'Subscription', availability: 'Preview', meta: ['Code completion', 'Editor integrations'], tags: ['agent', 'coding', 'assistant'] },
    { id: 'cursor-editor', name: 'Cursor', providerId: 'cursor', kind: 'AI agent', categories: ['ai-agents', 'developer-tools', 'applications'], description: 'AI-first code editor for building with models.', pricingModel: 'Subscription', availability: 'Preview', meta: ['Code editor', 'Agent mode'], tags: ['agent', 'coding', 'editor'] },
    { id: 'devin', name: 'Devin', providerId: 'cognition', kind: 'AI agent', categories: ['ai-agents'], description: 'AI agent for software engineering tasks.', pricingModel: 'Subscription', availability: 'Preview', meta: ['Software tasks', 'Autonomous'], tags: ['agent', 'coding', 'autonomous'] },
    { id: 'replit-agent', name: 'Replit Agent', providerId: 'replit', kind: 'AI agent', categories: ['ai-agents', 'developer-tools'], description: 'Describe an app and build it with an AI agent.', pricingModel: 'Subscription', availability: 'Preview', meta: ['App building', 'Browser-based'], tags: ['agent', 'coding', 'apps'] },
    
    { id: 'vs-code', name: 'Visual Studio Code', providerId: 'microsoft', kind: 'Developer tool', categories: ['developer-tools', 'applications'], description: 'Code editor with a huge extension ecosystem.', pricingModel: 'Free', availability: 'Preview', meta: ['Windows, macOS, Linux', 'Extensions'], tags: ['editor', 'ide', 'open-source'] },
    { id: 'github', name: 'GitHub', providerId: 'github', kind: 'Developer tool', categories: ['developer-tools', 'software'], description: 'Repositories, collaboration and CI for software teams.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['Git hosting', 'CI/CD'], tags: ['git', 'repositories', 'collaboration'] },
    { id: 'docker', name: 'Docker', providerId: 'docker', kind: 'Developer tool', categories: ['developer-tools', 'infrastructure'], description: 'Build, ship and run applications in containers.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['Containers', 'Desktop and CLI'], tags: ['containers', 'devops'] },
    { id: 'replit', name: 'Replit', providerId: 'replit', kind: 'Developer tool', categories: ['developer-tools', 'applications'], description: 'Browser-based IDE and hosting for building software.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['Browser IDE', 'Hosting'], tags: ['ide', 'hosting', 'coding'] },
    
    { id: 'figma', name: 'Figma', providerId: 'figma', kind: 'Software', categories: ['software', 'applications'], description: 'Interface design and prototyping, together in the browser.', pricingModel: 'Subscription', availability: 'Preview', meta: ['Web and desktop', 'Collaboration'], tags: ['design', 'ui', 'prototyping'] },
    { id: 'linear', name: 'Linear', providerId: 'linear', kind: 'Software', categories: ['software', 'applications'], description: 'Issue tracking and project planning for product teams.', pricingModel: 'Subscription', availability: 'Preview', meta: ['Web and desktop', 'Product teams'], tags: ['issues', 'planning', 'teams'] },
    { id: 'notion', name: 'Notion', providerId: 'notion', kind: 'Software', categories: ['software', 'applications'], description: 'Docs, wikis and projects in one workspace.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['Web and desktop', 'Workspace'], tags: ['docs', 'notes', 'workspace'] },
    { id: 'blender', name: 'Blender', providerId: 'blender', kind: 'Software', categories: ['software', 'applications'], description: 'Open-source 3D creation suite.', pricingModel: 'Free', availability: 'Preview', meta: ['Windows, macOS, Linux', 'Open source'], tags: ['3d', 'open-source', 'design'] },
    { id: 'raycast', name: 'Raycast', providerId: 'raycast', kind: 'Application', categories: ['applications', 'developer-tools'], description: 'Launcher and productivity layer for macOS.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['macOS', 'Extensions'], tags: ['launcher', 'productivity'] },
    { id: 'hugging-face', name: 'Hugging Face', providerId: 'hugging-face', kind: 'Software', categories: ['software', 'ai-models', 'datasets'], description: 'Models, datasets and spaces from the AI community.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['Models and datasets', 'Community'], tags: ['models', 'datasets', 'community', 'open-source'] },
    
    { id: 'kaggle-datasets', name: 'Kaggle Datasets', providerId: 'kaggle', kind: 'Dataset', categories: ['datasets'], description: 'Community datasets for machine learning and analysis.', pricingModel: 'Free to explore', availability: 'Preview', meta: ['Community data', 'Notebooks'], tags: ['data', 'ml', 'community'] },
    { id: 'common-crawl', name: 'Common Crawl', providerId: 'common-crawl', kind: 'Dataset', categories: ['datasets'], description: 'Open repository of web crawl data.', pricingModel: 'Free to explore', availability: 'Preview', meta: ['Public web data', 'Open data'], tags: ['data', 'web', 'open-data'] },
    
    { id: 'zapier', name: 'Zapier', providerId: 'zapier', kind: 'Automation', categories: ['automation', 'apis'], description: 'Connect apps and automate workflows without code.', pricingModel: 'Subscription', availability: 'Preview', meta: ['App integrations', 'No-code'], tags: ['workflows', 'integrations', 'no-code'] },
    { id: 'make', name: 'Make', providerId: 'make', kind: 'Automation', categories: ['automation'], description: 'Visual platform for building automated workflows.', pricingModel: 'Subscription', availability: 'Preview', meta: ['Visual builder', 'App integrations'], tags: ['workflows', 'integrations'] },
    { id: 'n8n', name: 'n8n', providerId: 'n8n', kind: 'Automation', categories: ['automation', 'developer-tools'], description: 'Workflow automation you can self-host or run in cloud.', pricingModel: 'Open source + cloud', availability: 'Preview', meta: ['Self-host', 'Visual builder'], tags: ['workflows', 'open-source', 'self-host'] },
    
    { id: 'vercel', name: 'Vercel', providerId: 'vercel', kind: 'Infrastructure', categories: ['infrastructure', 'developer-tools'], description: 'Deploy and scale web applications.', pricingModel: 'Usage-based', availability: 'Preview', meta: ['Hosting', 'Edge network'], tags: ['hosting', 'deploy', 'frontend'] },
    { id: 'supabase', name: 'Supabase', providerId: 'supabase', kind: 'Infrastructure', categories: ['infrastructure', 'apis', 'developer-tools'], description: 'Postgres backend with auth, storage and APIs.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['Postgres', 'Auth and storage'], tags: ['database', 'backend', 'postgres', 'open-source'] },
    { id: 'cloudflare', name: 'Cloudflare', providerId: 'cloudflare', kind: 'Infrastructure', categories: ['infrastructure', 'apis'], description: 'Edge network, security and developer platform.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['Edge network', 'Security'], tags: ['cdn', 'edge', 'security'] },
    
    { id: 'gitlens', name: 'GitLens', providerId: 'gitkraken', kind: 'Extension', categories: ['extensions', 'developer-tools'], description: 'Git history and blame, inside VS Code.', pricingModel: 'Free + paid', availability: 'Preview', meta: ['VS Code', 'Git history'], tags: ['git', 'vs-code', 'extension'] },
    { id: 'prettier', name: 'Prettier', providerId: 'prettier', kind: 'Extension', categories: ['extensions', 'developer-tools'], description: 'Opinionated code formatter for many languages.', pricingModel: 'Free', availability: 'Preview', meta: ['Editor extensions', 'CLI'], tags: ['formatting', 'open-source', 'extension'] },
    { id: 'eslint', name: 'ESLint', providerId: 'eslint', kind: 'Extension', categories: ['extensions', 'developer-tools'], description: 'Find and fix problems in JavaScript code.', pricingModel: 'Free', availability: 'Preview', meta: ['Editor extensions', 'CLI'], tags: ['linting', 'javascript', 'open-source', 'extension'] }
  ];
  
  /* Editorial only. No paid placement exists in this data shape on purpose:
     there is no sponsor field to fill. */
  var spotlight = [
    { id: 'spot-frontier', eyebrow: 'FRONTIER MODELS', headline: 'The frontier, in one place.', description: 'Model families from the labs pushing AI forward, side by side.', cta: 'EXPLORE MODELS', categoryId: 'frontier-models', art: 'FM', hue: 222, categories: ['frontier-models', 'ai-models'] },
    { id: 'spot-agents', eyebrow: 'AI AGENTS', headline: 'Agents that do the work.', description: 'Coding agents and assistants you can put on real tasks.', cta: 'DISCOVER AGENTS', categoryId: 'ai-agents', art: 'AG', hue: 265, categories: ['ai-agents'] },
    { id: 'spot-apis', eyebrow: 'APIs', headline: 'Build on serious APIs.', description: 'Model access, payments and infrastructure, one cart.', cta: 'EXPLORE APIs', categoryId: 'apis', art: 'API', hue: 162, categories: ['apis'] },
    { id: 'spot-tools', eyebrow: 'DEVELOPER TOOLS', headline: 'Made for builders.', description: 'Editors, platforms and tools from independent creators and major companies.', cta: 'EXPLORE TOOLS', categoryId: 'developer-tools', art: 'DEV', hue: 205, categories: ['developer-tools', 'software', 'applications', 'extensions'] },
    { id: 'spot-open', eyebrow: 'OPEN ECOSYSTEM', headline: 'Open models. Open data.', description: 'Weights and datasets you can inspect, run and build on.', cta: 'EXPLORE LLAMA', productId: 'llama', art: 'LL', hue: 214, categories: ['datasets', 'automation', 'infrastructure', 'frontier-models'] }
  ];
  
  /* Discovery rows are queries over the catalog, never duplicated markup.
     A row with no matching products is not rendered. */
  var rows = [
    { id: 'row-frontier', title: 'FRONTIER MODEL FAMILIES', description: 'The labs defining the current frontier.', match: { categories: ['frontier-models'] } },
    { id: 'row-model-apis', title: 'PAIR IT WITH AN API', description: 'Turn a model into a product.', match: { categories: ['apis'] }, crossCategory: true, showInCategories: ['frontier-models', 'ai-models'] },
    { id: 'row-model-agents', title: 'AGENTS BUILT ON MODELS', description: 'What people are building on top.', match: { categories: ['ai-agents'] }, crossCategory: true, showInCategories: ['frontier-models', 'ai-models'] },
    { id: 'row-agents', title: 'AI AGENTS TO EXPLORE', description: 'Agents for coding and real work.', match: { categories: ['ai-agents'] } },
    { id: 'row-apis', title: 'APIs TO BUILD ON', description: 'Access, credits and infrastructure APIs.', match: { categories: ['apis'] } },
    { id: 'row-extensions', title: 'EXTENSIONS', description: 'Small tools, daily leverage.', match: { categories: ['extensions'] } },
    { id: 'row-automation', title: 'AUTOMATION', description: 'Connect everything, automate the rest.', match: { categories: ['automation'] } },
    { id: 'row-infra', title: 'INFRASTRUCTURE', description: 'Deploy, scale and ship.', match: { categories: ['infrastructure'] } },
    { id: 'row-datasets', title: 'DATASETS & OPEN DATA', description: 'Data to train and build on.', match: { categories: ['datasets'] } },
    { id: 'row-software', title: 'POPULAR SOFTWARE', description: 'Software teams run on.', match: { categories: ['software'] } },
    { id: 'row-tools', title: 'DEVELOPER TOOLS', description: 'Editors and platforms builders live in.', match: { categories: ['developer-tools'] } },
    { id: 'row-free', title: 'FREE TO EXPLORE', description: 'Start without paying.', match: { pricingIncludes: ['Free', 'Open'] } }
  ];
  
  var rankingCategories = [
    { id: 'all', label: 'ALL' },
    { id: 'ai-models', label: 'AI MODELS' },
    { id: 'software', label: 'SOFTWARE' },
    { id: 'ai-agents', label: 'AI AGENTS' },
    { id: 'apis', label: 'APIs' },
    { id: 'developer-tools', label: 'DEVELOPER TOOLS' },
    { id: 'applications', label: 'APPLICATIONS' },
    { id: 'datasets', label: 'DATASETS' }
  ];
  
  /* Real rankings only: [{ productId, categoryId, note }].
     Empty until CDX has measured adoption, quality and activity.
     The UI shows an empty state instead of inventing a TOP 10. */
  var rankings = [];
  
  function byId(list, id) {
    for (var i = 0; i < list.length; i++)
      if (list[i].id === id) return list[i];
    return null;
  }
  
  NS.data = {
    categories: categories,
    providers: providers,
    products: products,
    spotlight: spotlight,
    rows: rows,
    rankingCategories: rankingCategories,
    rankings: rankings,
    categoryById: function(id) { return byId(categories, id); },
    providerById: function(id) { return byId(providers, id); },
    productById: function(id) { return byId(products, id); },
    productsForCategory: function(categoryId) {
      return products.filter(function(p) { return p.categories.indexOf(categoryId) !== -1; });
    },
    providersForCategory: function(categoryId) {
      return providers.filter(function(p) { return p.categories.indexOf(categoryId) !== -1; });
    },
    productsForProvider: function(providerId) {
      return products.filter(function(p) { return p.providerId === providerId; });
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);