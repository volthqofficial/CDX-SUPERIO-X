/* marketplace-data.js — single source of truth for Marketplace.
   Provider != product != model family != model version. Stable IDs only.
   No prices, ratings, usage, follower counts or rankings are invented for
   real companies. Sample listings are labeled sample:true. */
(function(global) {
  'use strict';

  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.data) return;

  var listingTypes = [
    { id: 'finished', label: 'Finished product', buyer: 'The usable or playable product.' },
    { id: 'source', label: 'Source code / software', buyer: 'The underlying source, engine, systems or tools.' },
    { id: 'both', label: 'Finished product + source', buyer: 'The finished product and its underlying software together.' },
    { id: 'component', label: 'Component', buyer: 'A module, library, mechanic or reusable system.' },
    { id: 'license', label: 'License / usage rights', buyer: 'Authorized usage rights without transferring the whole product.' }
  ];

  var aiCategories = [
    { id: 'ai-models', label: 'AI MODELS', group: 'ai' },
    { id: 'ai-agents', label: 'AI AGENTS', group: 'ai' },
    { id: 'ai-components', label: 'AI COMPONENTS', group: 'ai' },
    { id: 'ai-tools', label: 'AI TOOLS', group: 'ai' },
    { id: 'ai-extensions', label: 'AI EXTENSIONS', group: 'ai' },
    { id: 'ai-apis', label: 'AI APIs', group: 'ai' },
    { id: 'ai-infrastructure', label: 'AI INFRASTRUCTURE TOOLS', group: 'ai' }
  ];

  var appsCategories = [
    { id: 'software', label: 'SOFTWARE', group: 'apps' },
    { id: 'applications', label: 'APPLICATIONS', group: 'apps' },
    { id: 'code', label: 'CODE', group: 'apps' },
    { id: 'components', label: 'COMPONENTS', group: 'apps' },
    { id: 'tools', label: 'TOOLS', group: 'apps' },
    { id: 'extensions', label: 'EXTENSIONS', group: 'apps' },
    { id: 'digital-products', label: 'DIGITAL PRODUCTS', group: 'apps' },
    { id: 'developer-services', label: 'DEVELOPER SERVICES', group: 'apps' },
    { id: 'templates', label: 'TEMPLATES', group: 'apps' },
    { id: 'software-projects', label: 'SOFTWARE PROJECTS', group: 'apps' },
    { id: 'infrastructure', label: 'INFRASTRUCTURE TOOLS', group: 'apps' },
    { id: 'apis', label: 'APIs', group: 'apps' }
  ];

  var categories = aiCategories.concat(appsCategories).concat([
    { id: 'frontier-models', label: 'FRONTIER MODELS', group: 'ai' },
    { id: 'developer-tools', label: 'DEVELOPER TOOLS', group: 'apps' },
    { id: 'datasets', label: 'DATASETS', group: 'apps' },
    { id: 'automation', label: 'AUTOMATION', group: 'apps' }
  ]);

  var defaultLicense = {
    name: 'Preview terms',
    ownership: 'The creator keeps intellectual property. A purchase grants the rights named on this listing.',
    redistribution: 'Unauthorized resale or redistribution is not allowed.',
    updates: 'Update policy is confirmed by the seller at launch.',
    commercialUse: 'Commercial use depends on the listing type and license grant.'
  };

  /* kind: company | organization | creator.
     verified: only true when a representative has claimed the profile. */
  var providers = [
    { id: 'openai', name: 'OpenAI', initials: 'OA', hue: 162, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'ai-apis', 'apis'] },
    { id: 'anthropic', name: 'Anthropic', initials: 'AN', hue: 24, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'ai-apis', 'apis'] },
    { id: 'xai', name: 'xAI', initials: 'xA', hue: 0, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'ai-apis', 'apis'] },
    { id: 'meta', name: 'Meta', initials: 'ME', hue: 214, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models'] },
    { id: 'google', name: 'Google', initials: 'GO', hue: 45, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'ai-apis', 'apis'] },
    { id: 'mistral', name: 'Mistral AI', initials: 'MI', hue: 32, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'ai-apis', 'apis'] },
    { id: 'deepseek', name: 'DeepSeek', initials: 'DS', hue: 222, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models', 'ai-apis', 'apis'] },
    { id: 'alibaba', name: 'Alibaba', initials: 'AL', hue: 24, kind: 'company', verified: false, categories: ['frontier-models', 'ai-models'] },
    { id: 'microsoft', name: 'Microsoft', initials: 'MS', hue: 205, kind: 'company', verified: false, categories: ['tools', 'developer-tools', 'applications', 'software'] },
    { id: 'github', name: 'GitHub', initials: 'GH', hue: 260, kind: 'company', verified: false, categories: ['tools', 'developer-tools', 'ai-agents', 'software'] },
    { id: 'cursor', name: 'Cursor', initials: 'CU', hue: 230, kind: 'company', verified: false, categories: ['tools', 'developer-tools', 'ai-agents', 'ai-tools', 'applications'] },
    { id: 'cognition', name: 'Cognition', initials: 'CO', hue: 190, kind: 'company', verified: false, categories: ['ai-agents'] },
    { id: 'replit', name: 'Replit', initials: 'RE', hue: 16, kind: 'company', verified: false, categories: ['ai-agents', 'tools', 'developer-tools', 'applications'] },
    { id: 'stripe', name: 'Stripe', initials: 'ST', hue: 252, kind: 'company', verified: false, categories: ['apis', 'infrastructure'] },
    { id: 'figma', name: 'Figma', initials: 'FI', hue: 145, kind: 'company', verified: false, categories: ['software', 'applications'] },
    { id: 'linear', name: 'Linear', initials: 'LI', hue: 245, kind: 'company', verified: false, categories: ['software', 'applications'] },
    { id: 'notion', name: 'Notion', initials: 'NO', hue: 0, kind: 'company', verified: false, categories: ['software', 'applications'] },
    { id: 'raycast', name: 'Raycast', initials: 'RA', hue: 350, kind: 'company', verified: false, categories: ['applications', 'tools', 'developer-tools'] },
    { id: 'docker', name: 'Docker', initials: 'DO', hue: 202, kind: 'company', verified: false, categories: ['tools', 'developer-tools', 'infrastructure'] },
    { id: 'vercel', name: 'Vercel', initials: 'VE', hue: 0, kind: 'company', verified: false, categories: ['infrastructure', 'tools', 'developer-tools'] },
    { id: 'supabase', name: 'Supabase', initials: 'SU', hue: 152, kind: 'company', verified: false, categories: ['infrastructure', 'apis', 'tools', 'developer-tools'] },
    { id: 'cloudflare', name: 'Cloudflare', initials: 'CF', hue: 28, kind: 'company', verified: false, categories: ['infrastructure', 'apis'] },
    { id: 'zapier', name: 'Zapier', initials: 'ZA', hue: 18, kind: 'company', verified: false, categories: ['automation', 'tools', 'apis'] },
    { id: 'make', name: 'Make', initials: 'MA', hue: 275, kind: 'company', verified: false, categories: ['automation', 'tools'] },
    { id: 'n8n', name: 'n8n', initials: 'n8', hue: 340, kind: 'company', verified: false, categories: ['automation', 'tools', 'developer-tools'] },
    { id: 'hugging-face', name: 'Hugging Face', initials: 'HF', hue: 42, kind: 'company', verified: false, categories: ['ai-models', 'datasets', 'software', 'digital-products'] },
    { id: 'kaggle', name: 'Kaggle', initials: 'KA', hue: 198, kind: 'company', verified: false, categories: ['datasets', 'digital-products'] },
    { id: 'common-crawl', name: 'Common Crawl', initials: 'CC', hue: 120, kind: 'organization', verified: false, categories: ['datasets', 'digital-products'] },
    { id: 'gitkraken', name: 'GitKraken', initials: 'GK', hue: 168, kind: 'company', verified: false, categories: ['extensions', 'tools', 'developer-tools'] },
    { id: 'prettier', name: 'Prettier', initials: 'PR', hue: 320, kind: 'creator', verified: false, categories: ['extensions', 'tools', 'developer-tools'] },
    { id: 'eslint', name: 'ESLint', initials: 'ES', hue: 258, kind: 'creator', verified: false, categories: ['extensions', 'tools', 'developer-tools'] },
    { id: 'blender', name: 'Blender Foundation', initials: 'BL', hue: 26, kind: 'organization', verified: false, categories: ['software', 'applications'] },
    { id: 'cdx-sample-studio', name: 'CDX Sample Studio', initials: 'CS', hue: 200, kind: 'creator', verified: false, sample: true, categories: ['software', 'applications', 'code', 'components', 'software-projects'] },
    { id: 'cdx-sample-lab', name: 'CDX Sample Lab', initials: 'CL', hue: 280, kind: 'creator', verified: false, sample: true, categories: ['ai-components', 'ai-tools', 'ai-extensions', 'ai-infrastructure', 'templates', 'developer-services'] }
  ];

  function listing(base) {
    base.listingType = base.listingType || 'finished';
    base.license = base.license || defaultLicense;
    base.availability = base.availability || 'Preview';
    return base;
  }

  /* Preview catalog: real product families, generic verified facts only.
     availability "Preview" = not yet purchasable through CDX.
     sample:true listings are fictional CDX preview records. */
  var products = [
    listing({ id: 'gpt', name: 'GPT', providerId: 'openai', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'OpenAI model family for text, code and reasoning.', pricingModel: 'Usage-based', meta: ['Text and code', 'API access'], tags: ['llm', 'chat', 'reasoning', 'frontier'], staffPick: true }),
    listing({ id: 'claude', name: 'Claude', providerId: 'anthropic', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Anthropic model family built for reasoning, coding and long documents.', pricingModel: 'Usage-based', meta: ['Text and code', 'API access'], tags: ['llm', 'chat', 'coding', 'frontier'], staffPick: true }),
    listing({ id: 'grok', name: 'Grok', providerId: 'xai', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'xAI model family for reasoning and real-time knowledge.', pricingModel: 'Usage-based', meta: ['Text and code', 'API access'], tags: ['llm', 'chat', 'frontier'] }),
    listing({ id: 'gemini', name: 'Gemini', providerId: 'google', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Google multimodal model family across text, image, audio and code.', pricingModel: 'Usage-based', meta: ['Multimodal', 'API access'], tags: ['llm', 'multimodal', 'frontier'] }),
    listing({ id: 'llama', name: 'Llama', providerId: 'meta', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Meta open model family you can run and build on.', pricingModel: 'Open weights', meta: ['Open weights', 'Self-host'], tags: ['llm', 'open-source', 'open-weights', 'frontier'] }),
    listing({ id: 'mistral', name: 'Mistral', providerId: 'mistral', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Mistral AI model family, open and commercial.', pricingModel: 'Open + API', meta: ['Open models', 'API access'], tags: ['llm', 'open-source', 'frontier'] }),
    listing({ id: 'deepseek', name: 'DeepSeek', providerId: 'deepseek', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'DeepSeek open model family focused on reasoning and code.', pricingModel: 'Open weights', meta: ['Open weights', 'Reasoning'], tags: ['llm', 'open-source', 'open-weights', 'frontier'] }),
    listing({ id: 'qwen', name: 'Qwen', providerId: 'alibaba', kind: 'Model family', categories: ['frontier-models', 'ai-models'], description: 'Alibaba open model family across text, code and vision.', pricingModel: 'Open weights', meta: ['Open weights', 'Multimodal'], tags: ['llm', 'open-source', 'open-weights', 'frontier'] }),

    listing({ id: 'openai-api', name: 'OpenAI API', providerId: 'openai', kind: 'API', categories: ['apis', 'ai-apis'], description: 'Programmatic access to OpenAI models and tools.', pricingModel: 'Usage-based', meta: ['Models and tools', 'Documentation'], tags: ['api', 'credits', 'llm'] }),
    listing({ id: 'claude-api', name: 'Claude API', providerId: 'anthropic', kind: 'API', categories: ['apis', 'ai-apis'], description: 'Programmatic access to Claude models.', pricingModel: 'Usage-based', meta: ['Models', 'Documentation'], tags: ['api', 'credits', 'llm'] }),
    listing({ id: 'gemini-api', name: 'Gemini API', providerId: 'google', kind: 'API', categories: ['apis', 'ai-apis'], description: 'Programmatic access to Gemini models.', pricingModel: 'Usage-based', meta: ['Multimodal models', 'Documentation'], tags: ['api', 'credits', 'llm'] }),
    listing({ id: 'stripe-api', name: 'Stripe API', providerId: 'stripe', kind: 'API', categories: ['apis', 'infrastructure'], description: 'Payments infrastructure for internet businesses.', pricingModel: 'Usage-based', meta: ['Payments', 'Documentation'], tags: ['api', 'payments', 'billing'] }),

    listing({ id: 'github-copilot', name: 'GitHub Copilot', providerId: 'github', kind: 'AI agent', categories: ['ai-agents', 'ai-tools', 'tools', 'developer-tools'], description: 'AI pair programmer inside your editor and GitHub.', pricingModel: 'Subscription', meta: ['Code completion', 'Editor integrations'], tags: ['agent', 'coding', 'assistant'] }),
    listing({ id: 'cursor-editor', name: 'Cursor', providerId: 'cursor', kind: 'AI agent', categories: ['ai-agents', 'ai-tools', 'tools', 'developer-tools', 'applications'], description: 'AI-first code editor for building with models.', pricingModel: 'Subscription', meta: ['Code editor', 'Agent mode'], tags: ['agent', 'coding', 'editor'] }),
    listing({ id: 'devin', name: 'Devin', providerId: 'cognition', kind: 'AI agent', categories: ['ai-agents'], description: 'AI agent for software engineering tasks.', pricingModel: 'Subscription', meta: ['Software tasks', 'Autonomous'], tags: ['agent', 'coding', 'autonomous'] }),
    listing({ id: 'replit-agent', name: 'Replit Agent', providerId: 'replit', kind: 'AI agent', categories: ['ai-agents', 'ai-tools', 'tools', 'developer-tools'], description: 'Describe an app and build it with an AI agent.', pricingModel: 'Subscription', meta: ['App building', 'Browser-based'], tags: ['agent', 'coding', 'apps'] }),

    listing({ id: 'vs-code', name: 'Visual Studio Code', providerId: 'microsoft', kind: 'Developer tool', categories: ['tools', 'developer-tools', 'applications'], description: 'Code editor with a huge extension ecosystem.', pricingModel: 'Free', meta: ['Windows, macOS, Linux', 'Extensions'], tags: ['editor', 'ide', 'open-source'] }),
    listing({ id: 'github', name: 'GitHub', providerId: 'github', kind: 'Developer tool', categories: ['tools', 'developer-tools', 'software'], description: 'Repositories, collaboration and CI for software teams.', pricingModel: 'Free + paid', meta: ['Git hosting', 'CI/CD'], tags: ['git', 'repositories', 'collaboration'] }),
    listing({ id: 'docker', name: 'Docker', providerId: 'docker', kind: 'Developer tool', categories: ['tools', 'developer-tools', 'infrastructure'], description: 'Build, ship and run applications in containers.', pricingModel: 'Free + paid', meta: ['Containers', 'Desktop and CLI'], tags: ['containers', 'devops'] }),
    listing({ id: 'replit', name: 'Replit', providerId: 'replit', kind: 'Developer tool', categories: ['tools', 'developer-tools', 'applications'], description: 'Browser-based IDE and hosting for building software.', pricingModel: 'Free + paid', meta: ['Browser IDE', 'Hosting'], tags: ['ide', 'hosting', 'coding'] }),

    listing({ id: 'figma', name: 'Figma', providerId: 'figma', kind: 'Software', categories: ['software', 'applications'], description: 'Interface design and prototyping, together in the browser.', pricingModel: 'Subscription', meta: ['Web and desktop', 'Collaboration'], tags: ['design', 'ui', 'prototyping'] }),
    listing({ id: 'linear', name: 'Linear', providerId: 'linear', kind: 'Software', categories: ['software', 'applications'], description: 'Issue tracking and project planning for product teams.', pricingModel: 'Subscription', meta: ['Web and desktop', 'Product teams'], tags: ['issues', 'planning', 'teams'] }),
    listing({ id: 'notion', name: 'Notion', providerId: 'notion', kind: 'Software', categories: ['software', 'applications'], description: 'Docs, wikis and projects in one workspace.', pricingModel: 'Free + paid', meta: ['Web and desktop', 'Workspace'], tags: ['docs', 'notes', 'workspace'] }),
    listing({ id: 'blender', name: 'Blender', providerId: 'blender', kind: 'Software', categories: ['software', 'applications'], description: 'Open-source 3D creation suite.', pricingModel: 'Free', meta: ['Windows, macOS, Linux', 'Open source'], tags: ['3d', 'open-source', 'design'] }),
    listing({ id: 'raycast', name: 'Raycast', providerId: 'raycast', kind: 'Application', categories: ['applications', 'tools', 'developer-tools'], description: 'Launcher and productivity layer for macOS.', pricingModel: 'Free + paid', meta: ['macOS', 'Extensions'], tags: ['launcher', 'productivity'] }),
    listing({ id: 'hugging-face', name: 'Hugging Face', providerId: 'hugging-face', kind: 'Software', categories: ['software', 'ai-models', 'datasets', 'digital-products'], description: 'Models, datasets and spaces from the AI community.', pricingModel: 'Free + paid', meta: ['Models and datasets', 'Community'], tags: ['models', 'datasets', 'community', 'open-source'] }),

    listing({ id: 'kaggle-datasets', name: 'Kaggle Datasets', providerId: 'kaggle', kind: 'Dataset', categories: ['datasets', 'digital-products'], description: 'Community datasets for machine learning and analysis.', pricingModel: 'Free to explore', meta: ['Community data', 'Notebooks'], tags: ['data', 'ml', 'community'] }),
    listing({ id: 'common-crawl', name: 'Common Crawl', providerId: 'common-crawl', kind: 'Dataset', categories: ['datasets', 'digital-products'], description: 'Open repository of web crawl data.', pricingModel: 'Free to explore', meta: ['Public web data', 'Open data'], tags: ['data', 'web', 'open-data'] }),

    listing({ id: 'zapier', name: 'Zapier', providerId: 'zapier', kind: 'Automation', categories: ['automation', 'tools', 'apis'], description: 'Connect apps and automate workflows without code.', pricingModel: 'Subscription', meta: ['App integrations', 'No-code'], tags: ['workflows', 'integrations', 'no-code'] }),
    listing({ id: 'make', name: 'Make', providerId: 'make', kind: 'Automation', categories: ['automation', 'tools'], description: 'Visual platform for building automated workflows.', pricingModel: 'Subscription', meta: ['Visual builder', 'App integrations'], tags: ['workflows', 'integrations'] }),
    listing({ id: 'n8n', name: 'n8n', providerId: 'n8n', kind: 'Automation', categories: ['automation', 'tools', 'developer-tools'], description: 'Workflow automation you can self-host or run in cloud.', pricingModel: 'Open source + cloud', meta: ['Self-host', 'Visual builder'], tags: ['workflows', 'open-source', 'self-host'] }),

    listing({ id: 'vercel', name: 'Vercel', providerId: 'vercel', kind: 'Infrastructure', categories: ['infrastructure', 'tools', 'developer-tools'], description: 'Deploy and scale web applications.', pricingModel: 'Usage-based', meta: ['Hosting', 'Edge network'], tags: ['hosting', 'deploy', 'frontend'] }),
    listing({ id: 'supabase', name: 'Supabase', providerId: 'supabase', kind: 'Infrastructure', categories: ['infrastructure', 'apis', 'tools', 'developer-tools'], description: 'Postgres backend with auth, storage and APIs.', pricingModel: 'Free + paid', meta: ['Postgres', 'Auth and storage'], tags: ['database', 'backend', 'postgres', 'open-source'] }),
    listing({ id: 'cloudflare', name: 'Cloudflare', providerId: 'cloudflare', kind: 'Infrastructure', categories: ['infrastructure', 'apis'], description: 'Edge network, security and developer platform.', pricingModel: 'Free + paid', meta: ['Edge network', 'Security'], tags: ['cdn', 'edge', 'security'] }),

    listing({ id: 'gitlens', name: 'GitLens', providerId: 'gitkraken', kind: 'Extension', categories: ['extensions', 'tools', 'developer-tools'], description: 'Git history and blame, inside VS Code.', pricingModel: 'Free + paid', meta: ['VS Code', 'Git history'], tags: ['git', 'vs-code', 'extension'] }),
    listing({ id: 'prettier', name: 'Prettier', providerId: 'prettier', kind: 'Extension', categories: ['extensions', 'tools', 'developer-tools'], description: 'Opinionated code formatter for many languages.', pricingModel: 'Free', meta: ['Editor extensions', 'CLI'], tags: ['formatting', 'open-source', 'extension'] }),
    listing({ id: 'eslint', name: 'ESLint', providerId: 'eslint', kind: 'Extension', categories: ['extensions', 'tools', 'developer-tools'], description: 'Find and fix problems in JavaScript code.', pricingModel: 'Free', meta: ['Editor extensions', 'CLI'], tags: ['linting', 'javascript', 'open-source', 'extension'] }),

    listing({ id: 'sample-rally', name: 'Northline Rally', providerId: 'cdx-sample-studio', kind: 'Sample game', sample: true, listingType: 'finished', categories: ['software', 'applications'], description: 'Sample finished game listing used to show the finished-product offer type.', pricingModel: 'Preview', meta: ['Sample listing', 'Finished product'], tags: ['sample', 'game'] }),
    listing({ id: 'sample-rally-source', name: 'Northline Rally Source', providerId: 'cdx-sample-studio', kind: 'Sample source', sample: true, listingType: 'source', categories: ['code', 'software-projects'], description: 'Sample source-code listing for the same fictional game project.', pricingModel: 'Preview', meta: ['Sample listing', 'Source code'], tags: ['sample', 'source'] }),
    listing({ id: 'sample-rally-both', name: 'Northline Rally Complete', providerId: 'cdx-sample-studio', kind: 'Sample bundle', sample: true, listingType: 'both', categories: ['software', 'code', 'software-projects'], description: 'Sample bundle: finished game plus underlying software.', pricingModel: 'Preview', meta: ['Sample listing', 'Product and source'], tags: ['sample', 'bundle'] }),
    listing({ id: 'sample-rally-physics', name: 'Northline Vehicle Component', providerId: 'cdx-sample-studio', kind: 'Sample component', sample: true, listingType: 'component', categories: ['components', 'code'], description: 'Sample reusable vehicle component from the fictional project.', pricingModel: 'Preview', meta: ['Sample listing', 'Component'], tags: ['sample', 'component'] }),
    listing({ id: 'sample-rally-license', name: 'Northline Commercial License', providerId: 'cdx-sample-studio', kind: 'Sample license', sample: true, listingType: 'license', categories: ['software', 'code'], description: 'Sample commercial-use license for the fictional technology.', pricingModel: 'Preview', meta: ['Sample listing', 'Usage rights'], tags: ['sample', 'license'], license: { name: 'Sample commercial grant', ownership: 'CDX Sample Studio keeps the IP.', redistribution: 'No resale of the grant.', updates: 'Sample updates policy.', commercialUse: 'Commercial use allowed inside the sample grant.' } }),
    listing({ id: 'sample-ai-kit', name: 'Sample Retrieval Kit', providerId: 'cdx-sample-lab', kind: 'Sample AI component', sample: true, listingType: 'component', categories: ['ai-components', 'ai-tools'], description: 'Sample AI component listing for selector coverage.', pricingModel: 'Preview', meta: ['Sample listing', 'AI component'], tags: ['sample', 'rag'] }),
    listing({ id: 'sample-ai-ext', name: 'Sample Prompt Extension', providerId: 'cdx-sample-lab', kind: 'Sample AI extension', sample: true, listingType: 'finished', categories: ['ai-extensions'], description: 'Sample AI extension listing for selector coverage.', pricingModel: 'Free', meta: ['Sample listing', 'AI extension'], tags: ['sample', 'extension'] }),
    listing({ id: 'sample-ai-infra', name: 'Sample Eval Harness', providerId: 'cdx-sample-lab', kind: 'Sample AI infrastructure', sample: true, listingType: 'source', categories: ['ai-infrastructure'], description: 'Sample AI infrastructure listing. No benchmark scores are claimed.', pricingModel: 'Preview', meta: ['Sample listing', 'Eval harness'], tags: ['sample', 'eval'] }),
    listing({ id: 'sample-template', name: 'Sample Launch Template', providerId: 'cdx-sample-lab', kind: 'Sample template', sample: true, listingType: 'finished', categories: ['templates', 'digital-products'], description: 'Sample template listing for the APPS selector.', pricingModel: 'Free', meta: ['Sample listing', 'Template'], tags: ['sample', 'template'] }),
    listing({ id: 'sample-service', name: 'Sample Integration Service', providerId: 'cdx-sample-lab', kind: 'Sample service', sample: true, listingType: 'finished', categories: ['developer-services'], description: 'Sample developer-service listing. Booking needs a backend.', pricingModel: 'Preview', meta: ['Sample listing', 'Service'], tags: ['sample', 'service'] })
  ];

  var spotlight = [
    { id: 'spot-frontier', eyebrow: 'FRONTIER MODELS', headline: 'The frontier, in one place.', description: 'Model families from the labs pushing AI forward, side by side.', cta: 'EXPLORE MODELS', categoryId: 'ai-models', art: 'FM', hue: 222, categories: ['frontier-models', 'ai-models'] },
    { id: 'spot-agents', eyebrow: 'AI AGENTS', headline: 'Agents that do the work.', description: 'Coding agents and assistants you can put on real tasks.', cta: 'DISCOVER AGENTS', categoryId: 'ai-agents', art: 'AG', hue: 265, categories: ['ai-agents'] },
    { id: 'spot-apis', eyebrow: 'APIs', headline: 'Build on serious APIs.', description: 'Model access, payments and infrastructure, one cart.', cta: 'EXPLORE APIs', categoryId: 'apis', art: 'API', hue: 162, categories: ['apis', 'ai-apis'] },
    { id: 'spot-tools', eyebrow: 'TOOLS', headline: 'Made for builders.', description: 'Editors, platforms and tools from independent creators and major companies.', cta: 'EXPLORE TOOLS', categoryId: 'tools', art: 'DEV', hue: 205, categories: ['tools', 'developer-tools', 'software', 'applications', 'extensions'] },
    { id: 'spot-open', eyebrow: 'OPEN ECOSYSTEM', headline: 'Open models. Open data.', description: 'Weights and datasets you can inspect, run and build on.', cta: 'EXPLORE LLAMA', productId: 'llama', art: 'LL', hue: 214, categories: ['datasets', 'automation', 'infrastructure', 'frontier-models', 'digital-products'] }
  ];

  var rows = [
    { id: 'row-frontier', title: 'FRONTIER MODELS', description: 'Editorial model discovery. Never a paid carousel.', match: { categories: ['frontier-models', 'ai-models'] }, editorial: true },
    { id: 'row-trending', title: 'TRENDING', description: 'Preview catalog order. Live trend signal is not measured yet.', match: { previewSlice: 'trending' } },
    { id: 'row-new', title: 'NEW', description: 'Recently added preview listings.', match: { previewSlice: 'new' } },
    { id: 'row-staff', title: 'STAFF PICKS', description: 'Editorial picks. Not paid placement.', match: { staffPick: true } },
    { id: 'row-free', title: 'FREE', description: 'Start without paying.', match: { pricingIncludes: ['Free', 'Open'] } },
    { id: 'row-independent', title: 'INDEPENDENT', description: 'Creators and independent teams.', match: { independent: true } },
    { id: 'row-used', title: 'MOST USED', description: 'Usage is not measured yet. This row stays a preview shelf.', match: { previewSlice: 'used' } },
    { id: 'row-agents', title: 'AI AGENTS TO EXPLORE', description: 'Agents for coding and real work.', match: { categories: ['ai-agents'] } },
    { id: 'row-apis', title: 'APIs TO BUILD ON', description: 'Access, credits and infrastructure APIs.', match: { categories: ['apis', 'ai-apis'] } },
    { id: 'row-software', title: 'SOFTWARE', description: 'Software teams run on.', match: { categories: ['software'] } },
    { id: 'row-tools', title: 'TOOLS', description: 'Editors and platforms builders live in.', match: { categories: ['tools', 'developer-tools'] } }
  ];

  var rankingCategories = [
    { id: 'all', label: 'ALL' },
    { id: 'ai-models', label: 'AI MODELS' },
    { id: 'software', label: 'SOFTWARE' },
    { id: 'ai-agents', label: 'AI AGENTS' },
    { id: 'apis', label: 'APIs' },
    { id: 'tools', label: 'TOOLS' },
    { id: 'applications', label: 'APPLICATIONS' },
    { id: 'code', label: 'CODE' }
  ];

  /* Real rankings only. Empty until CDX has measured signal. */
  var rankings = [];

  /* Clearly labeled BOOST placements. Never mixed into FRONTIER MODELS
     or organic TOP 10. These are preview slots, not live ads. */
  var boosts = [
    { id: 'boost-sample-template', productId: 'sample-template', label: 'BOOST', note: 'Preview sponsored placement' }
  ];

  var frontierLabs = ['openai', 'anthropic', 'google', 'xai', 'meta', 'mistral', 'deepseek', 'hugging-face', 'cdx-sample-lab'];

  function byId(list, id) {
    for (var i = 0; i < list.length; i++)
      if (list[i].id === id) return list[i];
    return null;
  }

  function aliasCategory(id) {
    if (id === 'developer-tools') return 'tools';
    if (id === 'frontier-models') return 'ai-models';
    if (id === 'datasets') return 'digital-products';
    if (id === 'automation') return 'tools';
    return id;
  }

  NS.data = {
    listingTypes: listingTypes,
    aiCategories: aiCategories,
    appsCategories: appsCategories,
    categories: categories,
    providers: providers,
    products: products,
    spotlight: spotlight,
    rows: rows,
    rankingCategories: rankingCategories,
    rankings: rankings,
    boosts: boosts,
    frontierLabs: frontierLabs,
    defaultLicense: defaultLicense,
    categoryById: function(id) { return byId(categories, id); },
    listingTypeById: function(id) { return byId(listingTypes, id); },
    providerById: function(id) { return byId(providers, id); },
    productById: function(id) { return byId(products, id); },
    aliasCategory: aliasCategory,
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
