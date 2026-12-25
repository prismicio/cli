# Changelog

## [1.35.2](https://github.com/prismicio/cli/compare/v1.35.1...v1.35.2) (2026-12-25)


### Bug Fixes

* leave existing Next.js pages alone and install packages last ([#563](https://github.com/prismicio/cli/issues/563)) ([4207f89](https://github.com/prismicio/cli/commit/4207f89641aae5a3b995cdeb0ce1ea1074d8e0a9))

## [1.35.1](https://github.com/prismicio/cli/compare/v1.35.0...v1.35.1) (2026-12-23)


### Bug Fixes

* **mcp:** send the user intent with every tool call ([#558](https://github.com/prismicio/cli/issues/558)) ([5d8d168](https://github.com/prismicio/cli/commit/5d8d168911428f49b1a819233cccda8d09fc272e))
* **nextjs:** build a page type that has no pages with Cache Components ([#560](https://github.com/prismicio/cli/issues/560)) ([5008ab5](https://github.com/prismicio/cli/commit/5008ab5f533cb6cd70b1fdc43d468ae94192811b))
* **nextjs:** keep a missing page cached for minutes, not a month ([#561](https://github.com/prismicio/cli/issues/561)) ([781d3a6](https://github.com/prismicio/cli/commit/781d3a6f5c923bfb37f2c2c70789638b29a1f31e))
* **slice:** disconnect a removed slice from every type ([#562](https://github.com/prismicio/cli/issues/562)) ([af62b54](https://github.com/prismicio/cli/commit/af62b547e6cc677dd1c397d429f5338411145c9b))

## [1.35.0](https://github.com/prismicio/cli/compare/v1.34.1...v1.35.0) (2026-12-17)


### Features

* generate the host option for projects on any Prismic host ([#551](https://github.com/prismicio/cli/issues/551)) ([585e28c](https://github.com/prismicio/cli/commit/585e28c1dbb96da517ead08807e0efc155a7ff1c))

## [1.34.1](https://github.com/prismicio/cli/compare/v1.34.0...v1.34.1) (2026-12-15)


### Bug Fixes

* limit the experimental `prismic mcp` to an allowlist of tools ([#547](https://github.com/prismicio/cli/issues/547)) ([df1adec](https://github.com/prismicio/cli/commit/df1adecbd51345dae0696f8b919cba3511a84328))

## [1.34.0](https://github.com/prismicio/cli/compare/v1.33.0...v1.34.0) (2026-12-15)


### Features

* support the EU region ([#537](https://github.com/prismicio/cli/issues/537)) ([100381d](https://github.com/prismicio/cli/commit/100381d80b8c22f100c0c2440d600dadd4e8a1ab))

## [1.33.0](https://github.com/prismicio/cli/compare/v1.32.1...v1.33.0) (2026-12-14)


### Features

* name the host in repository errors ([#539](https://github.com/prismicio/cli/issues/539)) ([989e2fb](https://github.com/prismicio/cli/commit/989e2fbfa8f020ee8b821d6602a021b438d92098))
* **next:** delete the create-next-app starter home page during setup ([#545](https://github.com/prismicio/cli/issues/545)) ([2dd71e4](https://github.com/prismicio/cli/commit/2dd71e4ed7fef58a3b73bb3f9b016025e9397893))
* point agents to the live page editing guide in help ([#543](https://github.com/prismicio/cli/issues/543)) ([77d5d03](https://github.com/prismicio/cli/commit/77d5d032838e8e5d38e0b5b37b1fc4fafa558137))


### Bug Fixes

* show agent guidance in help only to agents ([#542](https://github.com/prismicio/cli/issues/542)) ([827d296](https://github.com/prismicio/cli/commit/827d2960ac85d35eac74e19d7592cf20878072df))

## [1.32.1](https://github.com/prismicio/cli/compare/v1.32.0...v1.32.1) (2026-12-09)


### Bug Fixes

* keep a custom type's route when editing it ([#533](https://github.com/prismicio/cli/issues/533)) ([c0051be](https://github.com/prismicio/cli/commit/c0051beffb82ce58517222f60c057ab0fb9b6e02))

## [1.32.0](https://github.com/prismicio/cli/compare/v1.31.0...v1.32.0) (2026-12-03)


### Features

* add experimental mcp command for agents without the MCP server ([#505](https://github.com/prismicio/cli/issues/505)) ([a13f014](https://github.com/prismicio/cli/commit/a13f0142443d820d5a78c9fa0860e1851b1ca06e))
* **repo:** open a given page with `repo view --web --path`, or print its link for agents ([#526](https://github.com/prismicio/cli/issues/526)) ([42d03b8](https://github.com/prismicio/cli/commit/42d03b85c8d31b31dd9ddf44fd9eeb78f57f3205))
* **slice:** connect several slices at once and reject unexpected arguments ([#520](https://github.com/prismicio/cli/issues/520)) ([8e82ad1](https://github.com/prismicio/cli/commit/8e82ad152cb47f4ee54a07e831ab0cd9c1392f73))


### Bug Fixes

* show Prismic's model errors on push ([#522](https://github.com/prismicio/cli/issues/522)) ([34fc898](https://github.com/prismicio/cli/commit/34fc898cbe856abab6c2f54a91990c79b0ec65df))

## [1.31.0](https://github.com/prismicio/cli/compare/v1.30.1...v1.31.0) (2026-11-26)


### Features

* allow link text and new tab by default ([#511](https://github.com/prismicio/cli/issues/511)) ([30ca7c4](https://github.com/prismicio/cli/commit/30ca7c4a92012c8982678f5b1ed01210fb180f23))
* let agents create a repository without a Prismic account ([#500](https://github.com/prismicio/cli/issues/500)) ([b2ba2cb](https://github.com/prismicio/cli/commit/b2ba2cbfcf868e27e18b903fc4cd31439d1234bd))


### Bug Fixes

* **login:** wait for agent logins until the code expires ([#504](https://github.com/prismicio/cli/issues/504)) ([ae63278](https://github.com/prismicio/cli/commit/ae632788938a5c3321ba47d8548544cb16292973))
* **nextjs:** use the root app and pages folders when src/ also exists ([#509](https://github.com/prismicio/cli/issues/509)) ([45896a2](https://github.com/prismicio/cli/commit/45896a2b699c969745a01c0b37b835f1ba799d1c))
* tell agents to reuse their task ID in the missing --task-id error ([#507](https://github.com/prismicio/cli/issues/507)) ([ad87431](https://github.com/prismicio/cli/commit/ad87431359ecbe0980f768d8ea054ac71a0e2dc9))

## [1.30.1](https://github.com/prismicio/cli/compare/v1.30.0...v1.30.1) (2026-11-19)


### Bug Fixes

* **sveltekit:** define the preview matcher in src/params.ts so SvelteKit 3 projects build ([#498](https://github.com/prismicio/cli/issues/498)) ([a40d6b6](https://github.com/prismicio/cli/commit/a40d6b66d1613a7a9d396c3c7a6d48aae1b852a5))

## [1.30.0](https://github.com/prismicio/cli/compare/v1.29.0...v1.30.0) (2026-11-17)


### Features

* tell agents to use --force only when the user asks ([#494](https://github.com/prismicio/cli/issues/494)) ([57df309](https://github.com/prismicio/cli/commit/57df30931cef576fe882f907c129cfd38fc63b69))


### Bug Fixes

* explain an invalid --repo instead of saying Prismic can't be reached ([#488](https://github.com/prismicio/cli/issues/488)) ([f62318f](https://github.com/prismicio/cli/commit/f62318f21d75990d2a7ed652fe4db4ff8a983f02))
* track new users and rejected agent runs in telemetry ([#493](https://github.com/prismicio/cli/issues/493)) ([67e5e74](https://github.com/prismicio/cli/commit/67e5e74928425d5bdd46d0e9661abfc8a2043553))

## [1.29.0](https://github.com/prismicio/cli/compare/v1.28.0...v1.29.0) (2026-11-16)


### Features

* guide agents through command help ([#487](https://github.com/prismicio/cli/issues/487)) ([e3f720a](https://github.com/prismicio/cli/commit/e3f720a69349fafbfa88c60d231a00f815f0e2c3))
* let slice field commands target the items zone ([#463](https://github.com/prismicio/cli/issues/463)) ([ce68e95](https://github.com/prismicio/cli/commit/ce68e95655a3673529bf2e7820b75cbad351b627))


### Bug Fixes

* **analytics:** give each run an ID that pairs its Start and End events ([#490](https://github.com/prismicio/cli/issues/490)) ([07bb352](https://github.com/prismicio/cli/commit/07bb352af6b72c901bc0c6a72283b3e1b6b85ee0))

## [1.28.0](https://github.com/prismicio/cli/compare/v1.27.0...v1.28.0) (2026-11-13)


### Features

* **auth:** log in with a code from any device ([#480](https://github.com/prismicio/cli/issues/480)) ([5eface2](https://github.com/prismicio/cli/commit/5eface2b67cc6b8cc25a5ae066f2817b505dcbee))
* **auth:** send the CLI version and OS to Auth0 ([#485](https://github.com/prismicio/cli/issues/485)) ([30624f0](https://github.com/prismicio/cli/commit/30624f0c0a28d71dc39e68852625310663c95f7c))
* log in again when a request is unauthorized ([ffa8dd0](https://github.com/prismicio/cli/commit/ffa8dd0e371b0c4a8fa16e8470d46881c4a33265))


### Bug Fixes

* **auth:** don't call a login cancelled when it saved before Ctrl-C ([#484](https://github.com/prismicio/cli/issues/484)) ([a228b58](https://github.com/prismicio/cli/commit/a228b58e25527fe329212c03c79653637b2aa545))
* include a task ID in the missing --task-id error ([#456](https://github.com/prismicio/cli/issues/456)) ([6780b49](https://github.com/prismicio/cli/commit/6780b490da3d2426d9e02b7a5c44efd676b56492))
* print the login URL once when port 5555 is in use ([#475](https://github.com/prismicio/cli/issues/475)) ([61918c9](https://github.com/prismicio/cli/commit/61918c967d6c4ff92d4b2a31a94b19d2e9440cb7))
* show a clear error when Prismic can't be reached ([#483](https://github.com/prismicio/cli/issues/483)) ([669d0a3](https://github.com/prismicio/cli/commit/669d0a3596dd45013f9adfd64a42ba010d88b7bd))
* type the port-blocking promise in the login test ([#477](https://github.com/prismicio/cli/issues/477)) ([869fa15](https://github.com/prismicio/cli/commit/869fa1517c615c520bfbd84de6549fcfcb3452a6))

## [1.27.0](https://github.com/prismicio/cli/compare/v1.26.0...v1.27.0) (2026-11-06)


### Features

* **nextjs:** support Cache Components ([#457](https://github.com/prismicio/cli/issues/457)) ([4959f8f](https://github.com/prismicio/cli/commit/4959f8fc720275c3f98560fe8200d3a1cb13d3e0))

## [1.26.0](https://github.com/prismicio/cli/compare/v1.25.0...v1.26.0) (2026-11-04)


### Features

* **init:** mark the project as connected after init ([#451](https://github.com/prismicio/cli/issues/451)) ([e5b2e91](https://github.com/prismicio/cli/commit/e5b2e915c7448246f89b88c95859b8bb8cefa752))

## [1.25.0](https://github.com/prismicio/cli/compare/v1.24.0...v1.25.0) (2026-11-02)


### Features

* **analytics:** record how and where each command runs ([#444](https://github.com/prismicio/cli/issues/444)) ([8625829](https://github.com/prismicio/cli/commit/86258295359be7ce38e8030bbcf287e740471bd9)), closes [#442](https://github.com/prismicio/cli/issues/442)

## [1.24.0](https://github.com/prismicio/cli/compare/v1.23.0...v1.24.0) (2026-10-15)


### Features

* **env:** print setup instructions after prismic env set ([#424](https://github.com/prismicio/cli/issues/424)) ([26c9426](https://github.com/prismicio/cli/commit/26c94264cc12abb983477e390d7babcdfeaa75d2))
* list repositories from the user API ([#419](https://github.com/prismicio/cli/issues/419)) ([036e781](https://github.com/prismicio/cli/commit/036e7814d76841a5227c3dc549d7cdb07eb38901))
* **sveltekit:** support SvelteKit 3 and @prismicio/svelte v3 ([#418](https://github.com/prismicio/cli/issues/418)) ([f0b89aa](https://github.com/prismicio/cli/commit/f0b89aad8a344f661acd9ca74ea73bb661065848))


### Bug Fixes

* use the declared version of packages that are not installed ([#423](https://github.com/prismicio/cli/issues/423)) ([0c29106](https://github.com/prismicio/cli/commit/0c29106e2574aaddab013f750c2d99a42d23c2fc))

## [1.23.0](https://github.com/prismicio/cli/compare/v1.22.1...v1.23.0) (2026-10-10)


### Features

* add `prismic dev` to edit local models in the Type Builder ([#324](https://github.com/prismicio/cli/issues/324)) ([b9d3584](https://github.com/prismicio/cli/commit/b9d3584d32bad8421ee20be6b46a46ec6e221aed))
* authenticate with a write API token ([#407](https://github.com/prismicio/cli/issues/407)) ([7175ce5](https://github.com/prismicio/cli/commit/7175ce51d67331b41e405621d31a6a54bbb2bbd0))

## [1.22.1](https://github.com/prismicio/cli/compare/v1.22.0...v1.22.1) (2026-10-05)


### Bug Fixes

* show a clear error for an unknown slice or type ID ([#402](https://github.com/prismicio/cli/issues/402)) ([b9b0493](https://github.com/prismicio/cli/commit/b9b0493cac15ae060f4644341f57b2915f4e671d))

## [1.22.0](https://github.com/prismicio/cli/compare/v1.21.0...v1.22.0) (2026-10-01)


### Features

* add `prismic slice upgrade-legacy` ([#388](https://github.com/prismicio/cli/issues/388)) ([c74832a](https://github.com/prismicio/cli/commit/c74832afb26c14e1d1109a7d2b1fc236732051a1))
* show legacy slices in `slice list` and `type view` ([#390](https://github.com/prismicio/cli/issues/390)) ([f48e90b](https://github.com/prismicio/cli/commit/f48e90b7f56f8cdf913a93c27625b5cfa28b0d8a))
* turn on the Type Builder in `prismic init` ([#389](https://github.com/prismicio/cli/issues/389)) ([439e4e7](https://github.com/prismicio/cli/commit/439e4e7fcacd0d756d9753269f0e0998004c0fc1))

## [1.21.0](https://github.com/prismicio/cli/compare/v1.20.0...v1.21.0) (2026-09-30)


### Features

* add `prismic gen page` and keep changed Nuxt `app.vue` files ([#372](https://github.com/prismicio/cli/issues/372)) ([18bc13d](https://github.com/prismicio/cli/commit/18bc13d54dd33257afeb79f1f967fcd9bf6700e1))
* **field:** add --default-true and --default-false for boolean fields ([#347](https://github.com/prismicio/cli/issues/347)) ([ab9519a](https://github.com/prismicio/cli/commit/ab9519a404dee4bc5fbd8d67dd1b3d317fdec9f7))
* **init:** add --repo-name option ([#348](https://github.com/prismicio/cli/issues/348)) ([ea648a4](https://github.com/prismicio/cli/commit/ea648a44414c57dcd597bd1005427c4bd5da44f7))


### Bug Fixes

* **init:** list next steps when the project is already set up ([#382](https://github.com/prismicio/cli/issues/382)) ([e8de377](https://github.com/prismicio/cli/commit/e8de3774acf8e4c6303f95a2819971a853acf062))
* never silently replace an existing slice or custom type ([#373](https://github.com/prismicio/cli/issues/373)) ([9cb9f37](https://github.com/prismicio/cli/commit/9cb9f371fdaaf1056048db92ad67dbfefdf6dfc9))
* **nuxt:** register the module with nuxt module add ([#375](https://github.com/prismicio/cli/issues/375)) ([25e8ab3](https://github.com/prismicio/cli/commit/25e8ab3db2ca184044d2dcdf7b8cdc1d83410b5e))
* report major upgrades and explain how to finish a failed install ([#371](https://github.com/prismicio/cli/issues/371)) ([6a6f1d6](https://github.com/prismicio/cli/commit/6a6f1d661da17bf233b7861e62f53301a2b992ae))
* **sveltekit:** keep prismic.config.json server-only ([#374](https://github.com/prismicio/cli/issues/374)) ([38286fc](https://github.com/prismicio/cli/commit/38286fc199f2857843e0abaa8265d4e2448229a6))
* **sveltekit:** remove the starter home page that hides the Prismic home page ([#383](https://github.com/prismicio/cli/issues/383)) ([a13117f](https://github.com/prismicio/cli/commit/a13117ffc1d2699fe459d15ca0a02f6a4452bba1))
* **type-create:** reject an existing type ID ([#345](https://github.com/prismicio/cli/issues/345)) ([0eb6fd4](https://github.com/prismicio/cli/commit/0eb6fd47761c18c393468e08e3b6d692adcc8bc8))


### Performance Improvements

* load the profile without the repository list ([#336](https://github.com/prismicio/cli/issues/336)) ([5ccd5e1](https://github.com/prismicio/cli/commit/5ccd5e14eb0989c8a095cd644c9be3638c1c1f1b))

## [1.20.0](https://github.com/prismicio/cli/compare/v1.19.0...v1.20.0) (2026-09-23)


### Features

* **analytics:** issue task IDs from the CLI ([#316](https://github.com/prismicio/cli/issues/316)) ([1213a3e](https://github.com/prismicio/cli/commit/1213a3ebabaac3058269ca1b40ec27998490c14c))
* **previews:** tell users to add the preview component ([#311](https://github.com/prismicio/cli/issues/311)) ([3f72bdd](https://github.com/prismicio/cli/commit/3f72bdd5d50919145fa84e7ff23e6856a480f0ed))

## [1.19.0](https://github.com/prismicio/cli/compare/v1.18.0...v1.19.0) (2026-09-18)


### Features

* **analytics:** attribute events to the user ([#309](https://github.com/prismicio/cli/issues/309)) ([a777446](https://github.com/prismicio/cli/commit/a777446ce7dd60f45a564c1d7f749f50fe40b830))
* **env:** make env commands public ([#306](https://github.com/prismicio/cli/issues/306)) ([b7e6f92](https://github.com/prismicio/cli/commit/b7e6f9200d8a9160be58a9f48304deb7286d0b4c))
* **help:** link to Prismic docs from command help ([00a8837](https://github.com/prismicio/cli/commit/00a883746bb5a4a5e1e50ab113c7f4e130a753bd))

## [1.18.0](https://github.com/prismicio/cli/compare/v1.17.0...v1.18.0) (2026-09-15)


### Features

* require a supported framework in `prismic repo create` ([#301](https://github.com/prismicio/cli/issues/301)) ([dff94dc](https://github.com/prismicio/cli/commit/dff94dcfcf74dddf95d87152a82b495f5eefe880))
* require the analytics options when an agent runs the CLI ([#302](https://github.com/prismicio/cli/issues/302)) ([e62fcac](https://github.com/prismicio/cli/commit/e62fcac9b8bef5654a85f90f735e59af92ca5531))


### Bug Fixes

* **field:** say a title is rich text limited to one heading ([#296](https://github.com/prismicio/cli/issues/296)) ([f1aef5c](https://github.com/prismicio/cli/commit/f1aef5c09150ce1249d5ce121845e0cdfcb4cc00))

## [1.17.0](https://github.com/prismicio/cli/compare/v1.16.0...v1.17.0) (2026-09-10)


### Features

* accept `--analytics-intent` and `--analytics-task-id` on every command ([#295](https://github.com/prismicio/cli/issues/295)) ([9e4d016](https://github.com/prismicio/cli/commit/9e4d016af459af7e507977b17b32afa42765642b))


### Bug Fixes

* **help:** describe the content model in the root help ([#286](https://github.com/prismicio/cli/issues/286)) ([4198198](https://github.com/prismicio/cli/commit/4198198d9985459c68a6c11cde2b2046bfc7c4fb))
* **init:** describe --repo as an existing repository domain ([#290](https://github.com/prismicio/cli/issues/290)) ([5bfcabb](https://github.com/prismicio/cli/commit/5bfcabbeeb0cf9d430d9e037fad255f74325c8d6))
* **preview:** say that previews need a preview URL and a simulator URL ([#285](https://github.com/prismicio/cli/issues/285)) ([399d0e4](https://github.com/prismicio/cli/commit/399d0e4064389a0788b11ab25a7a5e3f5944c1a6))
* **status:** show the commit as the first step of a push ([#288](https://github.com/prismicio/cli/issues/288)) ([1fb48dd](https://github.com/prismicio/cli/commit/1fb48ddc820c7f4c45b6ae0e10c5532990d00cda)), closes [#277](https://github.com/prismicio/cli/issues/277) [#276](https://github.com/prismicio/cli/issues/276)
* **type:** say where page routes live and how to change them ([#283](https://github.com/prismicio/cli/issues/283)) ([89619f4](https://github.com/prismicio/cli/commit/89619f4407300db731760b6b96b0e47bb63422b2))

## [1.16.0](https://github.com/prismicio/cli/compare/v1.15.0...v1.16.0) (2026-08-17)


### Features

* **init:** show starter-specific success message after handoff ([#261](https://github.com/prismicio/cli/issues/261)) ([d09b591](https://github.com/prismicio/cli/commit/d09b59186c33ce72218000644eb4738ce592d227))

## [1.15.0](https://github.com/prismicio/cli/compare/v1.14.0...v1.15.0) (2026-08-14)


### Features

* add `prismic gen slice-index` and regenerate index files on slice updates ([#258](https://github.com/prismicio/cli/issues/258)) ([948e27e](https://github.com/prismicio/cli/commit/948e27eee2cddcad8da6b419f138f9d24cc4d054))
* **instant-start:** remove Starter Preview on init handoff ([#257](https://github.com/prismicio/cli/issues/257)) ([600dcd3](https://github.com/prismicio/cli/commit/600dcd349b68af7c1d0ba331cabb7ad8e9dff6fe))
* **instant-start:** setup starter provisioned repo on init ([#245](https://github.com/prismicio/cli/issues/245)) ([74454bd](https://github.com/prismicio/cli/commit/74454bdebdc7f098235f0d5b461eabda38802160))


### Bug Fixes

* pull writes canonical model files and detects changes reliably ([#243](https://github.com/prismicio/cli/issues/243)) ([d5ab9bd](https://github.com/prismicio/cli/commit/d5ab9bd6b913bad51aac4c4a0d250b597594e1ef))
* quote slice IDs in generated slice index files when necessary ([#259](https://github.com/prismicio/cli/issues/259)) ([3ee5f47](https://github.com/prismicio/cli/commit/3ee5f4737158480689108d273dad4307a6e6cfef))

## [1.14.0](https://github.com/prismicio/cli/compare/v1.13.0...v1.14.0) (2026-07-31)


### Features

* add `--labels` option for rich text fields ([#234](https://github.com/prismicio/cli/issues/234)) ([700fca5](https://github.com/prismicio/cli/commit/700fca56d6ca0a106b62a5f7784de1faf8ad5502))
* add experimental `env` commands ([#227](https://github.com/prismicio/cli/issues/227)) ([faee425](https://github.com/prismicio/cli/commit/faee42549a52cfbf0e38c61d1f3c6f08f04e716c))
* support link type and custom type restrictions on link fields ([#236](https://github.com/prismicio/cli/issues/236)) ([4efa863](https://github.com/prismicio/cli/commit/4efa86320fc4aea3ff180de2c3063ff31cc565de))


### Bug Fixes

* only push and pull models with meaningful changes ([#217](https://github.com/prismicio/cli/issues/217)) ([980eac9](https://github.com/prismicio/cli/commit/980eac9119f643d97a4ae3de734f903d838a0c9f))

## [1.13.0](https://github.com/prismicio/cli/compare/v1.12.2...v1.13.0) (2026-07-16)


### Features

* activate the Prismic MCP server when creating a repository ([#223](https://github.com/prismicio/cli/issues/223)) ([c27fdfc](https://github.com/prismicio/cli/commit/c27fdfc33f949e4a01a2633a3eee0666d9083a4e))

## [1.12.2](https://github.com/prismicio/cli/compare/v1.12.1...v1.12.2) (2026-07-07)


### Bug Fixes

* support locale-scoped repository roles ([#215](https://github.com/prismicio/cli/issues/215)) ([220eb6d](https://github.com/prismicio/cli/commit/220eb6dfe3a0f03c8578f3a928443cbc303f9a54))

## [1.12.1](https://github.com/prismicio/cli/compare/v1.12.0...v1.12.1) (2026-07-07)


### Bug Fixes

* accept null role in account repository list ([829eb5a](https://github.com/prismicio/cli/commit/829eb5a3833f28657ddebaa9e9f5ce9cb6fe4731))
* accept null role in account repository list ([e73709f](https://github.com/prismicio/cli/commit/e73709feb41fe99fbeccbcd97766baf474b93c69))

## [1.12.0](https://github.com/prismicio/cli/compare/v1.11.0...v1.12.0) (2026-07-02)


### Features

* add `prismic init --no-setup` to skip framework scaffolding ([#206](https://github.com/prismicio/cli/issues/206)) ([5877f6e](https://github.com/prismicio/cli/commit/5877f6ec1225240d927b861ef47140fb0b9e0963))
* direct users to `prismic pull` after init ([#198](https://github.com/prismicio/cli/issues/198)) ([a979254](https://github.com/prismicio/cli/commit/a979254da39300ff926ca0725719eef016758243))
* set a master locale when creating a repository ([#208](https://github.com/prismicio/cli/issues/208)) ([7d0ffdf](https://github.com/prismicio/cli/commit/7d0ffdf06979fcd8c8bba46ff4d277ae1b5aeab9))
* **token:** add --name and --json options to token create ([#205](https://github.com/prismicio/cli/issues/205)) ([a4208d6](https://github.com/prismicio/cli/commit/a4208d6723ad3fa5604b7e4770f84d07e85c9d70))
* uninstall Slice Machine packages during init migration ([#196](https://github.com/prismicio/cli/issues/196)) ([294d15f](https://github.com/prismicio/cli/commit/294d15f7548849499cbe0fe809e1e34ff52c4914))


### Bug Fixes

* create new slices in the first configured library ([#199](https://github.com/prismicio/cli/issues/199)) ([b5dda43](https://github.com/prismicio/cli/commit/b5dda430d229fece066797bbd07be20923427be6))
* differentiate auth errors for missing token vs no access ([#204](https://github.com/prismicio/cli/issues/204)) ([72c46d5](https://github.com/prismicio/cli/commit/72c46d502358fdcacd86b3b896da3f45e6460e3a))
* resolve escaped &lt;/script&gt; in generated framework files ([#195](https://github.com/prismicio/cli/issues/195)) ([4192a7d](https://github.com/prismicio/cli/commit/4192a7dc00ff2b1ff91883933bca2de487fcb47c))

## [1.11.0](https://github.com/prismicio/cli/compare/v1.10.0...v1.11.0) (2026-06-17)


### Features

* allow `prismic init` migration on all Slice Machine repositories ([#192](https://github.com/prismicio/cli/issues/192)) ([7885b21](https://github.com/prismicio/cli/commit/7885b216ddc07fc46dccde87d2a261a2516283f9))

## [1.10.0](https://github.com/prismicio/cli/compare/v1.9.0...v1.10.0) (2026-06-03)


### Features

* **screenshots:** migrate to new service and delete on push ([#189](https://github.com/prismicio/cli/issues/189)) ([634d167](https://github.com/prismicio/cli/commit/634d16744c5c3340e8812eb1b09a45cc0ae6ec43))
* support PRISMIC_TOKEN env var to override stored token ([#191](https://github.com/prismicio/cli/issues/191)) ([38d799d](https://github.com/prismicio/cli/commit/38d799dc53f1aac4f7f176bf9de9264d97b4a4ef))

## [1.9.0](https://github.com/prismicio/cli/compare/v1.8.0...v1.9.0) (2026-05-21)


### Features

* **push:** handle delete custom type with documents ([#187](https://github.com/prismicio/cli/issues/187)) ([8218fba](https://github.com/prismicio/cli/commit/8218fba69eff2f59cb1de075893c0889f26d6a43))

## [1.8.0](https://github.com/prismicio/cli/compare/v1.7.2...v1.8.0) (2026-05-13)


### Features

* add default UID field to new repeatable types ([#184](https://github.com/prismicio/cli/issues/184)) ([89591e5](https://github.com/prismicio/cli/commit/89591e5b3850deacd3abd8631d37c944d3ae7fe3))
* configure preview and simulator URL on init ([#183](https://github.com/prismicio/cli/issues/183)) ([2979d6b](https://github.com/prismicio/cli/commit/2979d6b91aa7f0ee87ae7350dab0d863a8754e68))
* mark onboarding steps from CLI commands ([#178](https://github.com/prismicio/cli/issues/178)) ([9ae5b1d](https://github.com/prismicio/cli/commit/9ae5b1d50ecf0ebf927341634612beb07d67e483))
* **tracking:** identify CLI and detect AI agent harness ([#175](https://github.com/prismicio/cli/issues/175)) ([1d5c9ed](https://github.com/prismicio/cli/commit/1d5c9ed4b516b1877ea981e9dcabdc882303efad))
* use --name as repository domain in repo create and init ([#180](https://github.com/prismicio/cli/issues/180)) ([1b7e4bf](https://github.com/prismicio/cli/commit/1b7e4bf5e93369a34787951e424436446c0b371d))


### Bug Fixes

* map non-prod hosts to staging Amplitude ([#179](https://github.com/prismicio/cli/issues/179)) ([4d981f8](https://github.com/prismicio/cli/commit/4d981f8fc909117801ee44e03da55666eb99190e))
* windows compatibility ([#185](https://github.com/prismicio/cli/issues/185)) ([79e9cc9](https://github.com/prismicio/cli/commit/79e9cc9bf563ab5c0cf0d92986cd4a65b6ff43a9))

## [1.7.2](https://github.com/prismicio/cli/compare/v1.7.1...v1.7.2) (2026-05-05)


### Bug Fixes

* derive Amplitude server URL from host ([#173](https://github.com/prismicio/cli/issues/173)) ([cc6f2d7](https://github.com/prismicio/cli/commit/cc6f2d7a1c7ae90162f5fe0b1d984f2f8c0af861))
* rename stray segmentTrackEnd call to trackCommandEnd ([#177](https://github.com/prismicio/cli/issues/177)) ([90818aa](https://github.com/prismicio/cli/commit/90818aad321200d62a60388dd93c08719c36af92))

## [1.7.1](https://github.com/prismicio/cli/compare/v1.7.0...v1.7.1) (2026-05-02)


### Bug Fixes

* ignore cosmetic key-order drift in model comparisons ([#172](https://github.com/prismicio/cli/issues/172)) ([5a96016](https://github.com/prismicio/cli/commit/5a9601623e47730fb559f86df7b93d8a75154288))
* include untracked model files in dirty tree check ([#169](https://github.com/prismicio/cli/issues/169)) ([9e130c3](https://github.com/prismicio/cli/commit/9e130c33fc1ae6dd281a70d814da3f153918aa3a))

## [1.7.0](https://github.com/prismicio/cli/compare/v1.6.1...v1.7.0) (2026-05-01)


### Features

* add --env flag ([#167](https://github.com/prismicio/cli/issues/167)) ([3dbdb86](https://github.com/prismicio/cli/commit/3dbdb869b73a5c6fab987e2e5eda455ac98bfbe9))
* add examples to --help output for complex commands ([#154](https://github.com/prismicio/cli/issues/154)) ([a4e39db](https://github.com/prismicio/cli/commit/a4e39db3ba7e4645cd0d51fb0f381c48721230a8))
* add push, pull, and fetch commands ([#164](https://github.com/prismicio/cli/issues/164)) ([ef09ffa](https://github.com/prismicio/cli/commit/ef09ffac9e394b612e5c356d68718bb58de3c728))
* add status command and simplify model sync ([#166](https://github.com/prismicio/cli/issues/166)) ([f010fa5](https://github.com/prismicio/cli/commit/f010fa56b200d7b0dbd6d930cdd53bcd2e242754))
* create a new repository during init when --repo is not provided ([#147](https://github.com/prismicio/cli/issues/147)) ([a4a8aba](https://github.com/prismicio/cli/commit/a4a8aba1ab17203908cc2204e6f7a17a16a8f3b7))
* document group field dot notation in field add help ([#152](https://github.com/prismicio/cli/issues/152)) ([c353e2f](https://github.com/prismicio/cli/commit/c353e2fc0fd003e8fcf631d78a93167bd3e59a2f))
* **nuxt:** module doesn't require further configuration ([#165](https://github.com/prismicio/cli/issues/165)) ([31c2c56](https://github.com/prismicio/cli/commit/31c2c56a14958017181835874d64d78a0ad4c2f6))
* operate on local models only ([a744f54](https://github.com/prismicio/cli/commit/a744f5454743c2af41dd95c833c2af6e7ffdf655))
* print suggested next steps after mutating commands ([#157](https://github.com/prismicio/cli/issues/157)) ([3f53653](https://github.com/prismicio/cli/commit/3f536538a527d0e429ebe9f2bc97b0feab365382))
* surface content-relationship --field flag in help text ([#153](https://github.com/prismicio/cli/issues/153)) ([84390d1](https://github.com/prismicio/cli/commit/84390d162702e8afc06ad71a90bf347cf8bd8f76))
* surface prismic docs command in top-level help ([#155](https://github.com/prismicio/cli/issues/155)) ([bdbe6a3](https://github.com/prismicio/cli/commit/bdbe6a346de6365a87d732c1361930278eb6b57d))


### Bug Fixes

* preserve order for docs anchors instead of sorting alphabetically ([#151](https://github.com/prismicio/cli/issues/151)) ([494e82d](https://github.com/prismicio/cli/commit/494e82d44def18944d31307be3c77216b70018c4)), closes [#144](https://github.com/prismicio/cli/issues/144)
* **win32:** don't open extra terminal ([#159](https://github.com/prismicio/cli/issues/159)) ([d418cc9](https://github.com/prismicio/cli/commit/d418cc996e7d4a8264dd6ba67bed4e2ce2534393))

## [1.6.1](https://github.com/prismicio/cli/compare/v1.6.0...v1.6.1) (2026-04-15)


### Bug Fixes

* only send unknown or intentionally tracked errors to Segment ([#136](https://github.com/prismicio/cli/issues/136)) ([604e895](https://github.com/prismicio/cli/commit/604e895218dee2d68b57dcd55162c5a5465941da))


### Performance Improvements

* move token refresh to a detached subprocess ([#134](https://github.com/prismicio/cli/issues/134)) ([e189ed5](https://github.com/prismicio/cli/commit/e189ed5f39a3d973617e591af79f1667e47fa28b))

## [1.6.0](https://github.com/prismicio/cli/compare/v1.5.0...v1.6.0) (2026-04-15)


### Features

* add a consistent table formatter for tabular output ([#125](https://github.com/prismicio/cli/issues/125)) ([9a79c50](https://github.com/prismicio/cli/commit/9a79c50abb78ee311e2b9aa79a613d4885aff85d))
* add remote modeling commands for custom types, page types, and slices ([#83](https://github.com/prismicio/cli/issues/83)) ([78c13b0](https://github.com/prismicio/cli/commit/78c13b066814d95429cbb0f17fcd71f5ae793d98))
* move CLI config to cross-platform config directory ([#130](https://github.com/prismicio/cli/issues/130)) ([39fc1d7](https://github.com/prismicio/cli/commit/39fc1d750d0d7261df84d2b1a7c5046b614b45a3))


### Bug Fixes

* handle 404 errors with contextual messages ([#121](https://github.com/prismicio/cli/issues/121)) ([7f75f97](https://github.com/prismicio/cli/commit/7f75f978ca6509eac7572b78dac30754a4f30609))

## [1.5.0](https://github.com/prismicio/cli/compare/v1.4.0...v1.5.0) (2026-04-08)


### Features

* add `docs` command for browsing Prismic documentation ([#85](https://github.com/prismicio/cli/issues/85)) ([787a9c1](https://github.com/prismicio/cli/commit/787a9c186a2e13ed34f39d37cdfd04a1a498d718))
* notify when a newer CLI version is available ([#87](https://github.com/prismicio/cli/issues/87)) ([4025179](https://github.com/prismicio/cli/commit/4025179a7d6bc22a5cb2374eb2d864d15a003695))


### Bug Fixes

* use correct Amplitude vardata path ([#88](https://github.com/prismicio/cli/issues/88)) ([e7aa64c](https://github.com/prismicio/cli/commit/e7aa64c0ac49f2e25b33fa3c1e4fb272c5a5a744))
* use slice `id` instead of `name` for generated TypeScript types ([#90](https://github.com/prismicio/cli/issues/90)) ([d6f53e4](https://github.com/prismicio/cli/commit/d6f53e473a6527d6588ec64af3e37dc81e7c7605))

## [1.4.0](https://github.com/prismicio/cli/compare/v1.3.0...v1.4.0) (2026-04-02)


### Features

* support Slice Machine projects ([#84](https://github.com/prismicio/cli/issues/84)) ([6daa538](https://github.com/prismicio/cli/commit/6daa538b614298bc9c280eab9b6ec948ae0bcb0d))

## [1.3.0](https://github.com/prismicio/cli/compare/v1.2.1...v1.3.0) (2026-03-25)


### Features

* add `gen setup` command ([#73](https://github.com/prismicio/cli/issues/73)) ([9f1abb9](https://github.com/prismicio/cli/commit/9f1abb9fb03044b84ecb1bb92a864e6df34421f2))
* add documentAPIEndpoint to config ([#71](https://github.com/prismicio/cli/issues/71)) ([c647872](https://github.com/prismicio/cli/commit/c647872c9cff38622016479a794b92818836b9aa))
* add gen commands ([#68](https://github.com/prismicio/cli/issues/68)) ([3077302](https://github.com/prismicio/cli/commit/30773024f845dedc7aa7651ca26690f6a4c7ded6)), closes [#19](https://github.com/prismicio/cli/issues/19)
* add locale commands ([#66](https://github.com/prismicio/cli/issues/66)) ([b3507fb](https://github.com/prismicio/cli/commit/b3507fbc34960403c0f1aa9bd09f4adb563045a8))
* add repo commands ([#69](https://github.com/prismicio/cli/issues/69)) ([acf686e](https://github.com/prismicio/cli/commit/acf686e89b8b6f6e7aacc5508e58129d9d5ce839)), closes [#16](https://github.com/prismicio/cli/issues/16)
* add token commands ([#67](https://github.com/prismicio/cli/issues/67)) ([f02cfc3](https://github.com/prismicio/cli/commit/f02cfc3c906517f50d6027347227c9cc670d6251))
* generate page files for page types ([#63](https://github.com/prismicio/cli/issues/63)) ([1b40899](https://github.com/prismicio/cli/commit/1b408995f68843856eee883f2c84ad14cfb4a15c))
* manage routes in config for page types ([#62](https://github.com/prismicio/cli/issues/62)) ([6831aaa](https://github.com/prismicio/cli/commit/6831aaa3cff3013bb2eced1812a2d360013697c1))

## [1.2.1](https://github.com/prismicio/cli/compare/v1.2.0...v1.2.1) (2026-03-23)


### Bug Fixes

* slice file creation during sync ([#58](https://github.com/prismicio/cli/issues/58)) ([c50ec41](https://github.com/prismicio/cli/commit/c50ec41d0ed3f834258873969e42ed24ec54f231))

## [1.2.0](https://github.com/prismicio/cli/compare/v1.1.0...v1.2.0) (2026-03-21)


### Features

* add preview commands ([#55](https://github.com/prismicio/cli/issues/55)) ([b56262f](https://github.com/prismicio/cli/commit/b56262fad7d1fb5b789aad32565ff5757559a9eb))
* add webhook commands ([#35](https://github.com/prismicio/cli/issues/35)) ([c7c763a](https://github.com/prismicio/cli/commit/c7c763a875a523dc2c9804b46e3424bc3553543c))
* install dependencies on init ([#57](https://github.com/prismicio/cli/issues/57)) ([f180b07](https://github.com/prismicio/cli/commit/f180b07c6c0268eab6a231037b920fa96b3eff56))

## [1.1.0](https://github.com/prismicio/cli/compare/v1.0.0...v1.1.0) (2026-03-12)


### Features

* generate TypeScript types after sync and init ([#48](https://github.com/prismicio/cli/issues/48)) ([006e9b2](https://github.com/prismicio/cli/commit/006e9b25c476df1510c7eb007ac845813c22b5ba))

## 1.0.0 (2026-03-11)

Initial release.
