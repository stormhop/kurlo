export namespace api {
	
	export class APISpecCandidate {
	    path: string;
	    file?: string;
	    kind: string;
	    title?: string;
	    version?: string;
	    formatVersion?: string;
	    operations: number;
	    webhooks: number;
	    refFiles: number;
	    referencedBy: number;
	    error?: string;
	    services?: number;
	    messages?: number;
	    protocols?: string[];
	
	    static createFrom(source: any = {}) {
	        return new APISpecCandidate(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.file = source["file"];
	        this.kind = source["kind"];
	        this.title = source["title"];
	        this.version = source["version"];
	        this.formatVersion = source["formatVersion"];
	        this.operations = source["operations"];
	        this.webhooks = source["webhooks"];
	        this.refFiles = source["refFiles"];
	        this.referencedBy = source["referencedBy"];
	        this.error = source["error"];
	        this.services = source["services"];
	        this.messages = source["messages"];
	        this.protocols = source["protocols"];
	    }
	}
	export class APISpecFilePath {
	    path: string;
	    relative: string;
	    exists: boolean;
	    isDir?: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new APISpecFilePath(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.relative = source["relative"];
	        this.exists = source["exists"];
	        this.isDir = source["isDir"];
	        this.error = source["error"];
	    }
	}
	export class APISpecFolderInfo {
	    path: string;
	    candidates: APISpecCandidate[];
	    truncated?: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new APISpecFolderInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.candidates = this.convertValues(source["candidates"], APISpecCandidate);
	        this.truncated = source["truncated"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class APISpecLocation {
	    repo: string;
	    follow: string;
	    branch: string;
	    path: string;
	    version: string;
	    protoPaths?: string[];
	
	    static createFrom(source: any = {}) {
	        return new APISpecLocation(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.repo = source["repo"];
	        this.follow = source["follow"];
	        this.branch = source["branch"];
	        this.path = source["path"];
	        this.version = source["version"];
	        this.protoPaths = source["protoPaths"];
	    }
	}
	export class APISpecReadResult {
	    kind?: string;
	    content: string;
	    title: string;
	    version: string;
	    ref: string;
	    commit: string;
	    date: string;
	    files: string[];
	    warnings?: string[];
	    fetchedAt: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new APISpecReadResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.content = source["content"];
	        this.title = source["title"];
	        this.version = source["version"];
	        this.ref = source["ref"];
	        this.commit = source["commit"];
	        this.date = source["date"];
	        this.files = source["files"];
	        this.warnings = source["warnings"];
	        this.fetchedAt = source["fetchedAt"];
	        this.error = source["error"];
	    }
	}
	export class APISpecRepoInfo {
	    repo: string;
	    defaultBranch: string;
	    branch: string;
	    tag?: string;
	    commit: string;
	    branches: string[];
	    tags: string[];
	    candidates: APISpecCandidate[];
	    fetchedAt: number;
	    truncated?: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new APISpecRepoInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.repo = source["repo"];
	        this.defaultBranch = source["defaultBranch"];
	        this.branch = source["branch"];
	        this.tag = source["tag"];
	        this.commit = source["commit"];
	        this.branches = source["branches"];
	        this.tags = source["tags"];
	        this.candidates = this.convertValues(source["candidates"], APISpecCandidate);
	        this.fetchedAt = source["fetchedAt"];
	        this.truncated = source["truncated"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class APISpecVersion {
	    version: string;
	    commit: string;
	    date: string;
	    latest?: boolean;
	    note?: string;
	
	    static createFrom(source: any = {}) {
	        return new APISpecVersion(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.commit = source["commit"];
	        this.date = source["date"];
	        this.latest = source["latest"];
	        this.note = source["note"];
	    }
	}
	export class APISpecVersionsResult {
	    follow: string;
	    versions: APISpecVersion[];
	    head: string;
	    fetchedAt: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new APISpecVersionsResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.follow = source["follow"];
	        this.versions = this.convertValues(source["versions"], APISpecVersion);
	        this.head = source["head"];
	        this.fetchedAt = source["fetchedAt"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class BrowserExtensionResult {
	    path: string;
	    version: string;
	    browser: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new BrowserExtensionResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.version = source["version"];
	        this.browser = source["browser"];
	        this.error = source["error"];
	    }
	}
	export class CollectionTextFile {
	    path: string;
	    content: string;
	
	    static createFrom(source: any = {}) {
	        return new CollectionTextFile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.content = source["content"];
	    }
	}
	export class CollectionTextFilesResult {
	    root: string;
	    name: string;
	    files: CollectionTextFile[];
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new CollectionTextFilesResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.root = source["root"];
	        this.name = source["name"];
	        this.files = this.convertValues(source["files"], CollectionTextFile);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class DefaultWorkspaceLocationResult {
	    path: string;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new DefaultWorkspaceLocationResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.error = source["error"];
	    }
	}
	export class DownloadResult {
	    response: model.HttpResponse;
	    savedPath: string;
	
	    static createFrom(source: any = {}) {
	        return new DownloadResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.response = this.convertValues(source["response"], model.HttpResponse);
	        this.savedPath = source["savedPath"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class EnvFileValue {
	    key: string;
	    value: string;
	
	    static createFrom(source: any = {}) {
	        return new EnvFileValue(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.value = source["value"];
	    }
	}
	export class EnvFileImportResult {
	    path: string;
	    values: EnvFileValue[];
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new EnvFileImportResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.values = this.convertValues(source["values"], EnvFileValue);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class GitAuthConfigResult {
	    method: string;
	    sshKeyPath: string;
	
	    static createFrom(source: any = {}) {
	        return new GitAuthConfigResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.method = source["method"];
	        this.sshKeyPath = source["sshKeyPath"];
	    }
	}
	export class GitBranchEntry {
	    name: string;
	    fullName: string;
	    remote: string;
	    current: boolean;
	    upstream: string;
	
	    static createFrom(source: any = {}) {
	        return new GitBranchEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.fullName = source["fullName"];
	        this.remote = source["remote"];
	        this.current = source["current"];
	        this.upstream = source["upstream"];
	    }
	}
	export class GitStashEntry {
	    ref: string;
	    index: number;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new GitStashEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ref = source["ref"];
	        this.index = source["index"];
	        this.message = source["message"];
	    }
	}
	export class GitFileStatus {
	    path: string;
	    index: string;
	    worktree: string;
	    status: string;
	    managed: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GitFileStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.index = source["index"];
	        this.worktree = source["worktree"];
	        this.status = source["status"];
	        this.managed = source["managed"];
	    }
	}
	export class GitWorkspaceStatus {
	    isRepo: boolean;
	    workspaceRoot: string;
	    root: string;
	    missingRoot: boolean;
	    branch: string;
	    head: string;
	    upstream: string;
	    upstreamGone: boolean;
	    ahead: number;
	    behind: number;
	    pushCommitCount: number;
	    pushRemote: string;
	    operation: string;
	    clean: boolean;
	    files: GitFileStatus[];
	    remotes: string[];
	    stashes: GitStashEntry[];
	    error: string;
	    gitMissing: boolean;
	    authRequired: boolean;
	    authScheme: string;
	    authHost: string;
	    tokenRejected: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GitWorkspaceStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.isRepo = source["isRepo"];
	        this.workspaceRoot = source["workspaceRoot"];
	        this.root = source["root"];
	        this.missingRoot = source["missingRoot"];
	        this.branch = source["branch"];
	        this.head = source["head"];
	        this.upstream = source["upstream"];
	        this.upstreamGone = source["upstreamGone"];
	        this.ahead = source["ahead"];
	        this.behind = source["behind"];
	        this.pushCommitCount = source["pushCommitCount"];
	        this.pushRemote = source["pushRemote"];
	        this.operation = source["operation"];
	        this.clean = source["clean"];
	        this.files = this.convertValues(source["files"], GitFileStatus);
	        this.remotes = source["remotes"];
	        this.stashes = this.convertValues(source["stashes"], GitStashEntry);
	        this.error = source["error"];
	        this.gitMissing = source["gitMissing"];
	        this.authRequired = source["authRequired"];
	        this.authScheme = source["authScheme"];
	        this.authHost = source["authHost"];
	        this.tokenRejected = source["tokenRejected"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GitBranchListResult {
	    ok: boolean;
	    git: GitWorkspaceStatus;
	    current: string;
	    localBranches: GitBranchEntry[];
	    remoteBranches: GitBranchEntry[];
	    error: string;
	    output: string;
	
	    static createFrom(source: any = {}) {
	        return new GitBranchListResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.git = this.convertValues(source["git"], GitWorkspaceStatus);
	        this.current = source["current"];
	        this.localBranches = this.convertValues(source["localBranches"], GitBranchEntry);
	        this.remoteBranches = this.convertValues(source["remoteBranches"], GitBranchEntry);
	        this.error = source["error"];
	        this.output = source["output"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GitCommitEntry {
	    hash: string;
	    shortHash: string;
	    author: string;
	    date: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new GitCommitEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hash = source["hash"];
	        this.shortHash = source["shortHash"];
	        this.author = source["author"];
	        this.date = source["date"];
	        this.message = source["message"];
	    }
	}
	export class GitConflictFileResult {
	    ok: boolean;
	    git: GitWorkspaceStatus;
	    path: string;
	    content: string;
	    oursContent: string;
	    theirsContent: string;
	    oursAvailable: boolean;
	    theirsAvailable: boolean;
	    binary: boolean;
	    truncated: boolean;
	    oursTruncated: boolean;
	    theirsTruncated: boolean;
	    error: string;
	    output: string;
	
	    static createFrom(source: any = {}) {
	        return new GitConflictFileResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.git = this.convertValues(source["git"], GitWorkspaceStatus);
	        this.path = source["path"];
	        this.content = source["content"];
	        this.oursContent = source["oursContent"];
	        this.theirsContent = source["theirsContent"];
	        this.oursAvailable = source["oursAvailable"];
	        this.theirsAvailable = source["theirsAvailable"];
	        this.binary = source["binary"];
	        this.truncated = source["truncated"];
	        this.oursTruncated = source["oursTruncated"];
	        this.theirsTruncated = source["theirsTruncated"];
	        this.error = source["error"];
	        this.output = source["output"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GitDiffResult {
	    path: string;
	    diff: string;
	    stagedDiff: string;
	    unstagedDiff: string;
	    binary: boolean;
	    truncated: boolean;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new GitDiffResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.diff = source["diff"];
	        this.stagedDiff = source["stagedDiff"];
	        this.unstagedDiff = source["unstagedDiff"];
	        this.binary = source["binary"];
	        this.truncated = source["truncated"];
	        this.error = source["error"];
	    }
	}
	
	export class GitFileStatusResult {
	    ok: boolean;
	    scoped: boolean;
	    paths: string[];
	    files: GitFileStatus[];
	
	    static createFrom(source: any = {}) {
	        return new GitFileStatusResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.scoped = source["scoped"];
	        this.paths = source["paths"];
	        this.files = this.convertValues(source["files"], GitFileStatus);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GitLogResult {
	    ok: boolean;
	    git: GitWorkspaceStatus;
	    commits: GitCommitEntry[];
	    limit: number;
	    offset: number;
	    hasMore: boolean;
	    error: string;
	    output: string;
	
	    static createFrom(source: any = {}) {
	        return new GitLogResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.git = this.convertValues(source["git"], GitWorkspaceStatus);
	        this.commits = this.convertValues(source["commits"], GitCommitEntry);
	        this.limit = source["limit"];
	        this.offset = source["offset"];
	        this.hasMore = source["hasMore"];
	        this.error = source["error"];
	        this.output = source["output"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GitPullSummary {
	    changed: number;
	    added: number;
	    updated: number;
	    deleted: number;
	    renamed: number;
	
	    static createFrom(source: any = {}) {
	        return new GitPullSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.changed = source["changed"];
	        this.added = source["added"];
	        this.updated = source["updated"];
	        this.deleted = source["deleted"];
	        this.renamed = source["renamed"];
	    }
	}
	export class GitOperationResult {
	    ok: boolean;
	    git: GitWorkspaceStatus;
	    error: string;
	    output: string;
	    files: string[];
	    pullSummary: GitPullSummary;
	    commitCount: number;
	
	    static createFrom(source: any = {}) {
	        return new GitOperationResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.git = this.convertValues(source["git"], GitWorkspaceStatus);
	        this.error = source["error"];
	        this.output = source["output"];
	        this.files = source["files"];
	        this.pullSummary = this.convertValues(source["pullSummary"], GitPullSummary);
	        this.commitCount = source["commitCount"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GitPullRequestResult {
	    url: string;
	    branch: string;
	    base: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new GitPullRequestResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.branch = source["branch"];
	        this.base = source["base"];
	        this.error = source["error"];
	    }
	}
	
	
	export class GitTokenInfoResult {
	    host: string;
	    hasToken: boolean;
	    username: string;
	
	    static createFrom(source: any = {}) {
	        return new GitTokenInfoResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.host = source["host"];
	        this.hasToken = source["hasToken"];
	        this.username = source["username"];
	    }
	}
	
	export class HistoryResponseResult {
	    stored: boolean;
	    truncated: boolean;
	    payload?: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new HistoryResponseResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.stored = source["stored"];
	        this.truncated = source["truncated"];
	        this.payload = source["payload"];
	        this.error = source["error"];
	    }
	}
	export class ImportFileResult {
	    path: string;
	    name: string;
	    content: string;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new ImportFileResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.content = source["content"];
	        this.error = source["error"];
	    }
	}
	export class OpenAPISpecFileResult {
	    content: string;
	    exists: boolean;
	    path: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new OpenAPISpecFileResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.content = source["content"];
	        this.exists = source["exists"];
	        this.path = source["path"];
	        this.error = source["error"];
	    }
	}
	export class ProxyPlatformSupport {
	    systemProxy: boolean;
	    trustCertificate: boolean;
	    identifyProcess: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ProxyPlatformSupport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.systemProxy = source["systemProxy"];
	        this.trustCertificate = source["trustCertificate"];
	        this.identifyProcess = source["identifyProcess"];
	    }
	}
	export class RequestFileInfo {
	    path: string;
	    absolutePath: string;
	    name: string;
	    size: number;
	    contentType: string;
	    exists: boolean;
	    insideWorkspace: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new RequestFileInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.absolutePath = source["absolutePath"];
	        this.name = source["name"];
	        this.size = source["size"];
	        this.contentType = source["contentType"];
	        this.exists = source["exists"];
	        this.insideWorkspace = source["insideWorkspace"];
	        this.error = source["error"];
	    }
	}
	export class RequestFileYAMLResult {
	    ok: boolean;
	    id: string;
	    path: string;
	    content: string;
	    revision: string;
	    requestJson?: string;
	    error?: string;
	    line?: number;
	    conflict?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new RequestFileYAMLResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.id = source["id"];
	        this.path = source["path"];
	        this.content = source["content"];
	        this.revision = source["revision"];
	        this.requestJson = source["requestJson"];
	        this.error = source["error"];
	        this.line = source["line"];
	        this.conflict = source["conflict"];
	    }
	}
	export class ResponseBodyPageResult {
	    body: string;
	    page: number;
	    pageCount: number;
	    totalBytes: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new ResponseBodyPageResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.body = source["body"];
	        this.page = source["page"];
	        this.pageCount = source["pageCount"];
	        this.totalBytes = source["totalBytes"];
	        this.error = source["error"];
	    }
	}
	export class ResponseBytesResult {
	    data: string;
	    offset: number;
	    totalBytes: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new ResponseBytesResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.data = source["data"];
	        this.offset = source["offset"];
	        this.totalBytes = source["totalBytes"];
	        this.error = source["error"];
	    }
	}
	export class RunnerSecretCheck {
	    requestId: string;
	    http?: model.HttpRequest;
	    grpc?: model.GrpcRequest;
	
	    static createFrom(source: any = {}) {
	        return new RunnerSecretCheck(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.requestId = source["requestId"];
	        this.http = this.convertValues(source["http"], model.HttpRequest);
	        this.grpc = this.convertValues(source["grpc"], model.GrpcRequest);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class RunnerSecretCheckResult {
	    requestId: string;
	    failures: model.LinkedSecretFailure[];
	
	    static createFrom(source: any = {}) {
	        return new RunnerSecretCheckResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.requestId = source["requestId"];
	        this.failures = this.convertValues(source["failures"], model.LinkedSecretFailure);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SaveRequestStoreResult {
	    ok: boolean;
	    error?: string;
	    revision?: number;
	    needFull?: boolean;
	    delta?: boolean;
	    written?: string[];
	
	    static createFrom(source: any = {}) {
	        return new SaveRequestStoreResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.error = source["error"];
	        this.revision = source["revision"];
	        this.needFull = source["needFull"];
	        this.delta = source["delta"];
	        this.written = source["written"];
	    }
	}
	export class SaveResponseBodyResult {
	    savedPath: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new SaveResponseBodyResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.savedPath = source["savedPath"];
	        this.error = source["error"];
	    }
	}
	export class SecretActionResult {
	    ok: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new SecretActionResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.error = source["error"];
	    }
	}
	export class SecretBrowseResult {
	    ok: boolean;
	    kind?: string;
	    message?: string;
	    prefix: string;
	    entries: secrets.Entry[];
	    durationMs: number;
	
	    static createFrom(source: any = {}) {
	        return new SecretBrowseResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.kind = source["kind"];
	        this.message = source["message"];
	        this.prefix = source["prefix"];
	        this.entries = this.convertValues(source["entries"], secrets.Entry);
	        this.durationMs = source["durationMs"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SecretEnvVariable {
	    name: string;
	    credential: string;
	    saved: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SecretEnvVariable(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.credential = source["credential"];
	        this.saved = source["saved"];
	    }
	}
	export class SecretEnvExportResult {
	    ok: boolean;
	    error?: string;
	    path?: string;
	    variables: SecretEnvVariable[];
	
	    static createFrom(source: any = {}) {
	        return new SecretEnvExportResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.error = source["error"];
	        this.path = source["path"];
	        this.variables = this.convertValues(source["variables"], SecretEnvVariable);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SecretImportInput {
	    provider: string;
	    path: string;
	    version?: string;
	
	    static createFrom(source: any = {}) {
	        return new SecretImportInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.provider = source["provider"];
	        this.path = source["path"];
	        this.version = source["version"];
	    }
	}
	export class SecretImportKeys {
	    provider: string;
	    path: string;
	    version?: string;
	    keys: string[];
	    loadedAt: number;
	
	    static createFrom(source: any = {}) {
	        return new SecretImportKeys(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.provider = source["provider"];
	        this.path = source["path"];
	        this.version = source["version"];
	        this.keys = source["keys"];
	        this.loadedAt = source["loadedAt"];
	    }
	}
	export class SecretImportKeysResult {
	    ok: boolean;
	    kind?: string;
	    message?: string;
	    keys: string[];
	    loadedAt: number;
	    durationMs: number;
	
	    static createFrom(source: any = {}) {
	        return new SecretImportKeysResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.kind = source["kind"];
	        this.message = source["message"];
	        this.keys = source["keys"];
	        this.loadedAt = source["loadedAt"];
	        this.durationMs = source["durationMs"];
	    }
	}
	export class SecretProviderStatus {
	    providerId: string;
	    ok: boolean;
	    kind?: string;
	    message?: string;
	    detail?: string;
	    expiresInSeconds?: number;
	    policies?: string[];
	    durationMs: number;
	
	    static createFrom(source: any = {}) {
	        return new SecretProviderStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.providerId = source["providerId"];
	        this.ok = source["ok"];
	        this.kind = source["kind"];
	        this.message = source["message"];
	        this.detail = source["detail"];
	        this.expiresInSeconds = source["expiresInSeconds"];
	        this.policies = source["policies"];
	        this.durationMs = source["durationMs"];
	    }
	}
	export class SecretProviderUsage {
	    environmentId: string;
	    environmentName: string;
	    key: string;
	    path: string;
	    field?: string;
	    import?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SecretProviderUsage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.environmentId = source["environmentId"];
	        this.environmentName = source["environmentName"];
	        this.key = source["key"];
	        this.path = source["path"];
	        this.field = source["field"];
	        this.import = source["import"];
	    }
	}
	export class SecretProviderView {
	    id: string;
	    type: string;
	    name: string;
	    config: Record<string, any>;
	    valid: boolean;
	    problem?: string;
	    trusted: boolean;
	    trustChanged: boolean;
	    savedCredentials: string[];
	    usedBy: SecretProviderUsage[];
	    itemNames?: Record<string, string>;
	    fieldLanguage?: string;
	
	    static createFrom(source: any = {}) {
	        return new SecretProviderView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.type = source["type"];
	        this.name = source["name"];
	        this.config = source["config"];
	        this.valid = source["valid"];
	        this.problem = source["problem"];
	        this.trusted = source["trusted"];
	        this.trustChanged = source["trustChanged"];
	        this.savedCredentials = source["savedCredentials"];
	        this.usedBy = this.convertValues(source["usedBy"], SecretProviderUsage);
	        this.itemNames = source["itemNames"];
	        this.fieldLanguage = source["fieldLanguage"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SecretProvidersResult {
	    providers: SecretProviderView[];
	    cachedValues: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new SecretProvidersResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.providers = this.convertValues(source["providers"], SecretProviderView);
	        this.cachedValues = source["cachedValues"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SecretRefInput {
	    provider: string;
	    path: string;
	    field?: string;
	    version?: string;
	
	    static createFrom(source: any = {}) {
	        return new SecretRefInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.provider = source["provider"];
	        this.path = source["path"];
	        this.field = source["field"];
	        this.version = source["version"];
	    }
	}
	export class SecretRefTestResult {
	    itemName?: string;
	    ok: boolean;
	    kind?: string;
	    message?: string;
	    length: number;
	    fields: string[];
	    durationMs: number;
	
	    static createFrom(source: any = {}) {
	        return new SecretRefTestResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.itemName = source["itemName"];
	        this.ok = source["ok"];
	        this.kind = source["kind"];
	        this.message = source["message"];
	        this.length = source["length"];
	        this.fields = source["fields"];
	        this.durationMs = source["durationMs"];
	    }
	}
	export class SecretRevealResult {
	    value: string;
	    kind?: string;
	    message?: string;
	
	    static createFrom(source: any = {}) {
	        return new SecretRevealResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.value = source["value"];
	        this.kind = source["kind"];
	        this.message = source["message"];
	    }
	}
	export class WorkspaceDiagnostic {
	    scope: string;
	    severity: string;
	    path: string;
	    message: string;
	    workspaceId?: string;
	    collectionId?: string;
	    requestId?: string;
	    line?: number;
	    column?: number;
	    blocking: boolean;
	
	    static createFrom(source: any = {}) {
	        return new WorkspaceDiagnostic(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.scope = source["scope"];
	        this.severity = source["severity"];
	        this.path = source["path"];
	        this.message = source["message"];
	        this.workspaceId = source["workspaceId"];
	        this.collectionId = source["collectionId"];
	        this.requestId = source["requestId"];
	        this.line = source["line"];
	        this.column = source["column"];
	        this.blocking = source["blocking"];
	    }
	}
	export class WorkspaceLoadResult {
	    root: string;
	    payload: string;
	    diagnostics: WorkspaceDiagnostic[];
	    revision?: number;
	
	    static createFrom(source: any = {}) {
	        return new WorkspaceLoadResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.root = source["root"];
	        this.payload = source["payload"];
	        this.diagnostics = this.convertValues(source["diagnostics"], WorkspaceDiagnostic);
	        this.revision = source["revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class WorkspaceSecretRef {
	    key: string;
	    label: string;
	    scope: string;
	    rowKey: string;
	
	    static createFrom(source: any = {}) {
	        return new WorkspaceSecretRef(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.label = source["label"];
	        this.scope = source["scope"];
	        this.rowKey = source["rowKey"];
	    }
	}
	export class WorkspaceOpenResult {
	    ok: boolean;
	    root: string;
	    payload: string;
	    git: GitWorkspaceStatus;
	    missingSecrets: WorkspaceSecretRef[];
	    diagnostics: WorkspaceDiagnostic[];
	    error: string;
	    output: string;
	    pullSummary: GitPullSummary;
	    targetExists: boolean;
	
	    static createFrom(source: any = {}) {
	        return new WorkspaceOpenResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.root = source["root"];
	        this.payload = source["payload"];
	        this.git = this.convertValues(source["git"], GitWorkspaceStatus);
	        this.missingSecrets = this.convertValues(source["missingSecrets"], WorkspaceSecretRef);
	        this.diagnostics = this.convertValues(source["diagnostics"], WorkspaceDiagnostic);
	        this.error = source["error"];
	        this.output = source["output"];
	        this.pullSummary = this.convertValues(source["pullSummary"], GitPullSummary);
	        this.targetExists = source["targetExists"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class WorkspaceYAMLCheckResult {
	    ok: boolean;
	    line: number;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new WorkspaceYAMLCheckResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.line = source["line"];
	        this.message = source["message"];
	    }
	}
	export class WorkspaceYAMLFileResult {
	    ok: boolean;
	    path: string;
	    content: string;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new WorkspaceYAMLFileResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.path = source["path"];
	        this.content = source["content"];
	        this.error = source["error"];
	    }
	}

}

export namespace kafkaschema {
	
	export class Details {
	    type: string;
	    id: number;
	    version: number;
	    versions: number[];
	    messages: string[];
	    example: string;
	    schema?: string;
	
	    static createFrom(source: any = {}) {
	        return new Details(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.id = source["id"];
	        this.version = source["version"];
	        this.versions = source["versions"];
	        this.messages = source["messages"];
	        this.example = source["example"];
	        this.schema = source["schema"];
	    }
	}

}

export namespace model {
	
	export class AgentChangeField {
	    label: string;
	    change: string;
	    before?: string;
	    after?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentChangeField(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.change = source["change"];
	        this.before = source["before"];
	        this.after = source["after"];
	    }
	}
	export class AgentChangeSummary {
	    kind: string;
	    name: string;
	    location?: string;
	    detail?: string;
	    fields?: AgentChangeField[];
	
	    static createFrom(source: any = {}) {
	        return new AgentChangeSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.name = source["name"];
	        this.location = source["location"];
	        this.detail = source["detail"];
	        this.fields = this.convertValues(source["fields"], AgentChangeField);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentFileChange {
	    path: string;
	    before?: string;
	    after?: string;
	    tooLarge?: boolean;
	    reverted?: boolean;
	    summary?: AgentChangeSummary;
	
	    static createFrom(source: any = {}) {
	        return new AgentFileChange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.before = source["before"];
	        this.after = source["after"];
	        this.tooLarge = source["tooLarge"];
	        this.reverted = source["reverted"];
	        this.summary = this.convertValues(source["summary"], AgentChangeSummary);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentActivityEntry {
	    id: string;
	    time: number;
	    client: string;
	    chatId?: string;
	    tool: string;
	    status: string;
	    error?: string;
	    files: string[];
	    reverted: boolean;
	    workspace: string;
	    workspaceId?: string;
	    here?: boolean;
	    workspaceName?: string;
	    commit?: string;
	    branch?: string;
	    arguments: string;
	    result: string;
	    changes: AgentFileChange[];
	
	    static createFrom(source: any = {}) {
	        return new AgentActivityEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.time = source["time"];
	        this.client = source["client"];
	        this.chatId = source["chatId"];
	        this.tool = source["tool"];
	        this.status = source["status"];
	        this.error = source["error"];
	        this.files = source["files"];
	        this.reverted = source["reverted"];
	        this.workspace = source["workspace"];
	        this.workspaceId = source["workspaceId"];
	        this.here = source["here"];
	        this.workspaceName = source["workspaceName"];
	        this.commit = source["commit"];
	        this.branch = source["branch"];
	        this.arguments = source["arguments"];
	        this.result = source["result"];
	        this.changes = this.convertValues(source["changes"], AgentFileChange);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentActivityFilter {
	    workspaceId: string;
	    allWorkspaces: boolean;
	    client: string;
	    tool: string;
	    since: number;
	    until: number;
	    limit: number;
	    text?: string;
	    before?: string;
	    overviewSince?: number;
	    todaySince?: number;
	
	    static createFrom(source: any = {}) {
	        return new AgentActivityFilter(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workspaceId = source["workspaceId"];
	        this.allWorkspaces = source["allWorkspaces"];
	        this.client = source["client"];
	        this.tool = source["tool"];
	        this.since = source["since"];
	        this.until = source["until"];
	        this.limit = source["limit"];
	        this.text = source["text"];
	        this.before = source["before"];
	        this.overviewSince = source["overviewSince"];
	        this.todaySince = source["todaySince"];
	    }
	}
	export class AgentActivityOverview {
	    today: number;
	    week: number;
	    errors: number;
	    changed: number;
	    changes: AgentActivitySummary[];
	    problems: AgentActivitySummary[];
	
	    static createFrom(source: any = {}) {
	        return new AgentActivityOverview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.today = source["today"];
	        this.week = source["week"];
	        this.errors = source["errors"];
	        this.changed = source["changed"];
	        this.changes = this.convertValues(source["changes"], AgentActivitySummary);
	        this.problems = this.convertValues(source["problems"], AgentActivitySummary);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentActivitySummary {
	    id: string;
	    time: number;
	    client: string;
	    chatId?: string;
	    tool: string;
	    status: string;
	    error?: string;
	    files: string[];
	    reverted: boolean;
	    workspace: string;
	    workspaceId?: string;
	    here?: boolean;
	    workspaceName?: string;
	    commit?: string;
	    branch?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentActivitySummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.time = source["time"];
	        this.client = source["client"];
	        this.chatId = source["chatId"];
	        this.tool = source["tool"];
	        this.status = source["status"];
	        this.error = source["error"];
	        this.files = source["files"];
	        this.reverted = source["reverted"];
	        this.workspace = source["workspace"];
	        this.workspaceId = source["workspaceId"];
	        this.here = source["here"];
	        this.workspaceName = source["workspaceName"];
	        this.commit = source["commit"];
	        this.branch = source["branch"];
	    }
	}
	export class AgentActivityList {
	    entries: AgentActivitySummary[];
	    enabled: boolean;
	    error?: string;
	    hasMore?: boolean;
	    overview?: AgentActivityOverview;
	
	    static createFrom(source: any = {}) {
	        return new AgentActivityList(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.entries = this.convertValues(source["entries"], AgentActivitySummary);
	        this.enabled = source["enabled"];
	        this.error = source["error"];
	        this.hasMore = source["hasMore"];
	        this.overview = this.convertValues(source["overview"], AgentActivityOverview);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class AgentPlanCall {
	    tool: string;
	    target?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentPlanCall(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tool = source["tool"];
	        this.target = source["target"];
	    }
	}
	export class AgentPlan {
	    summary: string;
	    steps: string[];
	    calls: AgentPlanCall[];
	
	    static createFrom(source: any = {}) {
	        return new AgentPlan(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.summary = source["summary"];
	        this.steps = source["steps"];
	        this.calls = this.convertValues(source["calls"], AgentPlanCall);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentApproval {
	    plan?: AgentPlan;
	    external?: boolean;
	    id: string;
	    chatId: string;
	    turnId?: string;
	    toolUseId?: string;
	    tool: string;
	    kind: string;
	    arguments: string;
	    reason: string;
	    changes: AgentFileChange[];
	
	    static createFrom(source: any = {}) {
	        return new AgentApproval(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.plan = this.convertValues(source["plan"], AgentPlan);
	        this.external = source["external"];
	        this.id = source["id"];
	        this.chatId = source["chatId"];
	        this.turnId = source["turnId"];
	        this.toolUseId = source["toolUseId"];
	        this.tool = source["tool"];
	        this.kind = source["kind"];
	        this.arguments = source["arguments"];
	        this.reason = source["reason"];
	        this.changes = this.convertValues(source["changes"], AgentFileChange);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentAttachment {
	    name: string;
	    id?: string;
	    mediaType?: string;
	    preview?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentAttachment(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.id = source["id"];
	        this.mediaType = source["mediaType"];
	        this.preview = source["preview"];
	    }
	}
	
	
	export class AiUsage {
	    input: number;
	    output: number;
	    cacheRead: number;
	    cacheWrite: number;
	    reasoning: number;
	    cost?: number;
	    costCurrency?: string;
	
	    static createFrom(source: any = {}) {
	        return new AiUsage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.input = source["input"];
	        this.output = source["output"];
	        this.cacheRead = source["cacheRead"];
	        this.cacheWrite = source["cacheWrite"];
	        this.reasoning = source["reasoning"];
	        this.cost = source["cost"];
	        this.costCurrency = source["costCurrency"];
	    }
	}
	export class AiBlock {
	    mediaType?: string;
	    type: string;
	    text?: string;
	    id?: string;
	    name?: string;
	    input?: string;
	    server?: string;
	    isError?: boolean;
	    signature?: string;
	    data?: string;
	
	    static createFrom(source: any = {}) {
	        return new AiBlock(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mediaType = source["mediaType"];
	        this.type = source["type"];
	        this.text = source["text"];
	        this.id = source["id"];
	        this.name = source["name"];
	        this.input = source["input"];
	        this.server = source["server"];
	        this.isError = source["isError"];
	        this.signature = source["signature"];
	        this.data = source["data"];
	    }
	}
	export class AiMessage {
	    role: string;
	    blocks: AiBlock[];
	    attachments?: AgentAttachment[];
	
	    static createFrom(source: any = {}) {
	        return new AiMessage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.role = source["role"];
	        this.blocks = this.convertValues(source["blocks"], AiBlock);
	        this.attachments = this.convertValues(source["attachments"], AgentAttachment);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentChat {
	    archivedAt?: number;
	    messageOffset?: number;
	    messageCount?: number;
	    workspaceId: string;
	    contextTokens?: number;
	    contextWindow?: number;
	    effort?: string;
	    driver?: string;
	    externalThreadId?: string;
	    id: string;
	    title: string;
	    workspace: string;
	    createdAt: number;
	    updatedAt: number;
	    collection: string;
	    environment: string;
	    connectionId: string;
	    model: string;
	    messages: AiMessage[];
	    usage: AiUsage;
	    allowedTools: string[];
	    ownBranch?: boolean;
	    branch?: string;
	    mode?: string;
	    allowedHosts?: string[];
	    budgetTokens?: number;
	    budgetRequests?: number;
	    requestsSent?: number;
	    summary?: string;
	    summaryBefore?: number;
	
	    static createFrom(source: any = {}) {
	        return new AgentChat(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.archivedAt = source["archivedAt"];
	        this.messageOffset = source["messageOffset"];
	        this.messageCount = source["messageCount"];
	        this.workspaceId = source["workspaceId"];
	        this.contextTokens = source["contextTokens"];
	        this.contextWindow = source["contextWindow"];
	        this.effort = source["effort"];
	        this.driver = source["driver"];
	        this.externalThreadId = source["externalThreadId"];
	        this.id = source["id"];
	        this.title = source["title"];
	        this.workspace = source["workspace"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	        this.collection = source["collection"];
	        this.environment = source["environment"];
	        this.connectionId = source["connectionId"];
	        this.model = source["model"];
	        this.messages = this.convertValues(source["messages"], AiMessage);
	        this.usage = this.convertValues(source["usage"], AiUsage);
	        this.allowedTools = source["allowedTools"];
	        this.ownBranch = source["ownBranch"];
	        this.branch = source["branch"];
	        this.mode = source["mode"];
	        this.allowedHosts = source["allowedHosts"];
	        this.budgetTokens = source["budgetTokens"];
	        this.budgetRequests = source["budgetRequests"];
	        this.requestsSent = source["requestsSent"];
	        this.summary = source["summary"];
	        this.summaryBefore = source["summaryBefore"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentChatSummary {
	    archivedAt?: number;
	    workspaceId: string;
	    driver?: string;
	    id: string;
	    title: string;
	    createdAt: number;
	    updatedAt: number;
	
	    static createFrom(source: any = {}) {
	        return new AgentChatSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.archivedAt = source["archivedAt"];
	        this.workspaceId = source["workspaceId"];
	        this.driver = source["driver"];
	        this.id = source["id"];
	        this.title = source["title"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	}
	
	export class AgentMcpPair {
	    key: string;
	    value?: string;
	    set?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AgentMcpPair(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.value = source["value"];
	        this.set = source["set"];
	    }
	}
	export class AgentMcpServer {
	    id: string;
	    name: string;
	    kind: string;
	    url?: string;
	    command?: string;
	    args: string[];
	    headers: AgentMcpPair[];
	    env: AgentMcpPair[];
	    enabled: boolean;
	    auth?: string;
	    oauthClientId?: string;
	    signedIn?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AgentMcpServer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.kind = source["kind"];
	        this.url = source["url"];
	        this.command = source["command"];
	        this.args = source["args"];
	        this.headers = this.convertValues(source["headers"], AgentMcpPair);
	        this.env = this.convertValues(source["env"], AgentMcpPair);
	        this.enabled = source["enabled"];
	        this.auth = source["auth"];
	        this.oauthClientId = source["oauthClientId"];
	        this.signedIn = source["signedIn"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentMcpServersState {
	    servers: AgentMcpServer[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentMcpServersState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.servers = this.convertValues(source["servers"], AgentMcpServer);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentMcpToolInfo {
	    name: string;
	    description?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentMcpToolInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	    }
	}
	export class AgentMcpTestResult {
	    ok: boolean;
	    tools: AgentMcpToolInfo[];
	    resources?: boolean;
	    prompts?: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentMcpTestResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.tools = this.convertValues(source["tools"], AgentMcpToolInfo);
	        this.resources = source["resources"];
	        this.prompts = source["prompts"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class AgentTemplate {
	    title: string;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentTemplate(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.text = source["text"];
	    }
	}
	export class AgentWorkspaceNotes {
	    path: string;
	    exists: boolean;
	    content: string;
	    tooLarge?: boolean;
	    templates: AgentTemplate[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentWorkspaceNotes(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.exists = source["exists"];
	        this.content = source["content"];
	        this.tooLarge = source["tooLarge"];
	        this.templates = this.convertValues(source["templates"], AgentTemplate);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentNotesSaveResult {
	    ok: boolean;
	    error?: string;
	    conflict?: boolean;
	    current?: string;
	    currentExists?: boolean;
	    notes: AgentWorkspaceNotes;
	
	    static createFrom(source: any = {}) {
	        return new AgentNotesSaveResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.error = source["error"];
	        this.conflict = source["conflict"];
	        this.current = source["current"];
	        this.currentExists = source["currentExists"];
	        this.notes = this.convertValues(source["notes"], AgentWorkspaceNotes);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class AgentResult {
	    ok: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.error = source["error"];
	    }
	}
	export class AgentSendInput {
	    attachments?: string[];
	    workspaceId: string;
	    effort?: string;
	    driver?: string;
	    chatId: string;
	    turnId: string;
	    text: string;
	    collection: string;
	    environment: string;
	    connectionId: string;
	    model: string;
	    ownBranch?: boolean;
	    editFrom?: number;
	    mode?: string;
	    allowedHosts?: string[];
	    budgetTokens?: number;
	    budgetRequests?: number;
	
	    static createFrom(source: any = {}) {
	        return new AgentSendInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.attachments = source["attachments"];
	        this.workspaceId = source["workspaceId"];
	        this.effort = source["effort"];
	        this.driver = source["driver"];
	        this.chatId = source["chatId"];
	        this.turnId = source["turnId"];
	        this.text = source["text"];
	        this.collection = source["collection"];
	        this.environment = source["environment"];
	        this.connectionId = source["connectionId"];
	        this.model = source["model"];
	        this.ownBranch = source["ownBranch"];
	        this.editFrom = source["editFrom"];
	        this.mode = source["mode"];
	        this.allowedHosts = source["allowedHosts"];
	        this.budgetTokens = source["budgetTokens"];
	        this.budgetRequests = source["budgetRequests"];
	    }
	}
	
	export class LinkedSecretFailure {
	    provider: string;
	    path: string;
	    field?: string;
	    version?: string;
	    kind: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new LinkedSecretFailure(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.provider = source["provider"];
	        this.path = source["path"];
	        this.field = source["field"];
	        this.version = source["version"];
	        this.kind = source["kind"];
	        this.message = source["message"];
	    }
	}
	export class TimelineEvent {
	    label: string;
	    atMs: number;
	    detail?: string;
	
	    static createFrom(source: any = {}) {
	        return new TimelineEvent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.atMs = source["atMs"];
	        this.detail = source["detail"];
	    }
	}
	export class ConnectionInfo {
	    reused: boolean;
	    wasIdle: boolean;
	    localAddr?: string;
	    remoteAddr?: string;
	    protocol?: string;
	    tlsVersion?: string;
	    tlsCipher?: string;
	    alpn?: string;
	    serverName?: string;
	    addresses?: string[];
	
	    static createFrom(source: any = {}) {
	        return new ConnectionInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.reused = source["reused"];
	        this.wasIdle = source["wasIdle"];
	        this.localAddr = source["localAddr"];
	        this.remoteAddr = source["remoteAddr"];
	        this.protocol = source["protocol"];
	        this.tlsVersion = source["tlsVersion"];
	        this.tlsCipher = source["tlsCipher"];
	        this.alpn = source["alpn"];
	        this.serverName = source["serverName"];
	        this.addresses = source["addresses"];
	    }
	}
	export class SentRequest {
	    method: string;
	    url: string;
	    proto: string;
	    headers: KeyValue[];
	
	    static createFrom(source: any = {}) {
	        return new SentRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.method = source["method"];
	        this.url = source["url"];
	        this.proto = source["proto"];
	        this.headers = this.convertValues(source["headers"], KeyValue);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TestResult {
	    name: string;
	    passed: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new TestResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.passed = source["passed"];
	        this.error = source["error"];
	    }
	}
	export class ScriptResult {
	    tests: TestResult[];
	    logs?: string[];
	    error?: string;
	    skippedRequest?: boolean;
	    nextRequest?: string;
	    collectionVariables?: Record<string, string>;
	    collectionVariablesRemoved?: string[];
	
	    static createFrom(source: any = {}) {
	        return new ScriptResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tests = this.convertValues(source["tests"], TestResult);
	        this.logs = source["logs"];
	        this.error = source["error"];
	        this.skippedRequest = source["skippedRequest"];
	        this.nextRequest = source["nextRequest"];
	        this.collectionVariables = source["collectionVariables"];
	        this.collectionVariablesRemoved = source["collectionVariablesRemoved"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ResponseTime {
	    total: number;
	    prepare: number;
	    socketInitialization: number;
	    dnsLookup: number;
	    tcpHandshake: number;
	    tlsHandshake: number;
	    send?: number;
	    waitingTTFB: number;
	    download: number;
	    process: number;
	    secrets?: number;
	
	    static createFrom(source: any = {}) {
	        return new ResponseTime(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.total = source["total"];
	        this.prepare = source["prepare"];
	        this.socketInitialization = source["socketInitialization"];
	        this.dnsLookup = source["dnsLookup"];
	        this.tcpHandshake = source["tcpHandshake"];
	        this.tlsHandshake = source["tlsHandshake"];
	        this.send = source["send"];
	        this.waitingTTFB = source["waitingTTFB"];
	        this.download = source["download"];
	        this.process = source["process"];
	        this.secrets = source["secrets"];
	    }
	}
	export class KeyValue {
	    key: string;
	    value: string;
	    enabled: boolean;
	    isFile: boolean;
	    fileName: string;
	    contentType: string;
	
	    static createFrom(source: any = {}) {
	        return new KeyValue(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.value = source["value"];
	        this.enabled = source["enabled"];
	        this.isFile = source["isFile"];
	        this.fileName = source["fileName"];
	        this.contentType = source["contentType"];
	    }
	}
	export class HttpResponse {
	    kafkaStopReason?: string;
	    natsMessages?: boolean;
	    natsStopReason?: string;
	    amqpMessages?: boolean;
	    amqpStopReason?: string;
	    statusCode: number;
	    status: string;
	    headers: KeyValue[];
	    body: string;
	    duration: number;
	    timings: ResponseTime;
	    size: number;
	    headersSize?: number;
	    encodedBodySize?: number;
	    error?: string;
	    preRequestResult: ScriptResult;
	    testResult: ScriptResult;
	    sentRequests?: SentRequest[];
	    connection: ConnectionInfo;
	    timeline?: TimelineEvent[];
	    skipped?: boolean;
	    skipReason?: string;
	    warnings?: string[];
	    linkedSecretFailures?: LinkedSecretFailure[];
	    browserHiddenHeaders?: string[];
	    previewImageBase64?: string;
	    previewMediaType?: string;
	    bodyIsBinary?: boolean;
	    bodySniffedType?: string;
	    bodyOmitted?: boolean;
	    bodyPaged?: boolean;
	    bodyTotalBytes?: number;
	    collectionVariableUpdates?: Record<string, string>;
	    collectionVariablesRemoved?: string[];
	    environmentUpdates?: Record<string, string>;
	    environmentRemoved?: string[];
	    globalVariableUpdates?: Record<string, string>;
	    globalVariablesRemoved?: string[];
	    llm?: string;
	
	    static createFrom(source: any = {}) {
	        return new HttpResponse(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kafkaStopReason = source["kafkaStopReason"];
	        this.natsMessages = source["natsMessages"];
	        this.natsStopReason = source["natsStopReason"];
	        this.amqpMessages = source["amqpMessages"];
	        this.amqpStopReason = source["amqpStopReason"];
	        this.statusCode = source["statusCode"];
	        this.status = source["status"];
	        this.headers = this.convertValues(source["headers"], KeyValue);
	        this.body = source["body"];
	        this.duration = source["duration"];
	        this.timings = this.convertValues(source["timings"], ResponseTime);
	        this.size = source["size"];
	        this.headersSize = source["headersSize"];
	        this.encodedBodySize = source["encodedBodySize"];
	        this.error = source["error"];
	        this.preRequestResult = this.convertValues(source["preRequestResult"], ScriptResult);
	        this.testResult = this.convertValues(source["testResult"], ScriptResult);
	        this.sentRequests = this.convertValues(source["sentRequests"], SentRequest);
	        this.connection = this.convertValues(source["connection"], ConnectionInfo);
	        this.timeline = this.convertValues(source["timeline"], TimelineEvent);
	        this.skipped = source["skipped"];
	        this.skipReason = source["skipReason"];
	        this.warnings = source["warnings"];
	        this.linkedSecretFailures = this.convertValues(source["linkedSecretFailures"], LinkedSecretFailure);
	        this.browserHiddenHeaders = source["browserHiddenHeaders"];
	        this.previewImageBase64 = source["previewImageBase64"];
	        this.previewMediaType = source["previewMediaType"];
	        this.bodyIsBinary = source["bodyIsBinary"];
	        this.bodySniffedType = source["bodySniffedType"];
	        this.bodyOmitted = source["bodyOmitted"];
	        this.bodyPaged = source["bodyPaged"];
	        this.bodyTotalBytes = source["bodyTotalBytes"];
	        this.collectionVariableUpdates = source["collectionVariableUpdates"];
	        this.collectionVariablesRemoved = source["collectionVariablesRemoved"];
	        this.environmentUpdates = source["environmentUpdates"];
	        this.environmentRemoved = source["environmentRemoved"];
	        this.globalVariableUpdates = source["globalVariableUpdates"];
	        this.globalVariablesRemoved = source["globalVariablesRemoved"];
	        this.llm = source["llm"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AiStep {
	    index: number;
	    method: string;
	    url: string;
	    requestBody: string;
	    blocks: AiBlock[];
	    toolResults: AiBlock[];
	    stopReason: string;
	    rawStopReason: string;
	    model: string;
	    usage: AiUsage;
	    hasUsage: boolean;
	    firstTokenMs: number;
	    durationMs: number;
	    error?: string;
	    http: HttpResponse;
	
	    static createFrom(source: any = {}) {
	        return new AiStep(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.index = source["index"];
	        this.method = source["method"];
	        this.url = source["url"];
	        this.requestBody = source["requestBody"];
	        this.blocks = this.convertValues(source["blocks"], AiBlock);
	        this.toolResults = this.convertValues(source["toolResults"], AiBlock);
	        this.stopReason = source["stopReason"];
	        this.rawStopReason = source["rawStopReason"];
	        this.model = source["model"];
	        this.usage = this.convertValues(source["usage"], AiUsage);
	        this.hasUsage = source["hasUsage"];
	        this.firstTokenMs = source["firstTokenMs"];
	        this.durationMs = source["durationMs"];
	        this.error = source["error"];
	        this.http = this.convertValues(source["http"], HttpResponse);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AgentTurn {
	    chat: AgentChat;
	    messages: AiMessage[];
	    steps: AiStep[];
	    text: string;
	    usage: AiUsage;
	    hasUsage: boolean;
	    warnings: string[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentTurn(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.chat = this.convertValues(source["chat"], AgentChat);
	        this.messages = this.convertValues(source["messages"], AiMessage);
	        this.steps = this.convertValues(source["steps"], AiStep);
	        this.text = source["text"];
	        this.usage = this.convertValues(source["usage"], AiUsage);
	        this.hasUsage = source["hasUsage"];
	        this.warnings = source["warnings"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class AiConnection {
	    id: string;
	    kind: string;
	    label: string;
	    baseUrl: string;
	    model: string;
	    hasKey: boolean;
	    keyHint: string;
	    default: boolean;
	    provider: string;
	
	    static createFrom(source: any = {}) {
	        return new AiConnection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.kind = source["kind"];
	        this.label = source["label"];
	        this.baseUrl = source["baseUrl"];
	        this.model = source["model"];
	        this.hasKey = source["hasKey"];
	        this.keyHint = source["keyHint"];
	        this.default = source["default"];
	        this.provider = source["provider"];
	    }
	}
	export class AiConnectState {
	    status: string;
	    kind?: string;
	    authUrl: string;
	    error?: string;
	    connection?: AiConnection;
	
	    static createFrom(source: any = {}) {
	        return new AiConnectState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.status = source["status"];
	        this.kind = source["kind"];
	        this.authUrl = source["authUrl"];
	        this.error = source["error"];
	        this.connection = this.convertValues(source["connection"], AiConnection);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class AiConnectionInput {
	    id: string;
	    kind: string;
	    label: string;
	    baseUrl: string;
	    key: string;
	    model: string;
	
	    static createFrom(source: any = {}) {
	        return new AiConnectionInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.kind = source["kind"];
	        this.label = source["label"];
	        this.baseUrl = source["baseUrl"];
	        this.key = source["key"];
	        this.model = source["model"];
	    }
	}
	export class AiConnectionModel {
	    efforts?: string[];
	    defaultEffort?: string;
	    id: string;
	    name: string;
	    recommended: boolean;
	    weakTools: boolean;
	    contextWindow?: number;
	
	    static createFrom(source: any = {}) {
	        return new AiConnectionModel(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.efforts = source["efforts"];
	        this.defaultEffort = source["defaultEffort"];
	        this.id = source["id"];
	        this.name = source["name"];
	        this.recommended = source["recommended"];
	        this.weakTools = source["weakTools"];
	        this.contextWindow = source["contextWindow"];
	    }
	}
	export class AiConnectionTestResult {
	    ok: boolean;
	    models: AiConnectionModel[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new AiConnectionTestResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.models = this.convertValues(source["models"], AiConnectionModel);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AiConnectionsState {
	    connections: AiConnection[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new AiConnectionsState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.connections = this.convertValues(source["connections"], AiConnection);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AiLocalServer {
	    name: string;
	    baseUrl: string;
	    models: AiConnectionModel[];
	
	    static createFrom(source: any = {}) {
	        return new AiLocalServer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.baseUrl = source["baseUrl"];
	        this.models = this.convertValues(source["models"], AiConnectionModel);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AiLocalDiscovery {
	    servers: AiLocalServer[];
	
	    static createFrom(source: any = {}) {
	        return new AiLocalDiscovery(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.servers = this.convertValues(source["servers"], AiLocalServer);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class AiToolServer {
	    name: string;
	    request: HttpRequest;
	
	    static createFrom(source: any = {}) {
	        return new AiToolServer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.request = this.convertValues(source["request"], HttpRequest);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AiSettings {
	    temperature?: number;
	    topP?: number;
	    maxTokens?: number;
	    stream: boolean;
	    thinking?: string;
	    idleTimeoutSec?: number;
	    cachePrompt?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AiSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.temperature = source["temperature"];
	        this.topP = source["topP"];
	        this.maxTokens = source["maxTokens"];
	        this.stream = source["stream"];
	        this.thinking = source["thinking"];
	        this.idleTimeoutSec = source["idleTimeoutSec"];
	        this.cachePrompt = source["cachePrompt"];
	    }
	}
	export class GraphQLPayload {
	    query: string;
	    variables: string;
	    operationName: string;
	
	    static createFrom(source: any = {}) {
	        return new GraphQLPayload(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.query = source["query"];
	        this.variables = source["variables"];
	        this.operationName = source["operationName"];
	    }
	}
	export class LinkedRequest {
	    id: string;
	    collection: string;
	    path: string;
	    request: HttpRequest;
	
	    static createFrom(source: any = {}) {
	        return new LinkedRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.collection = source["collection"];
	        this.path = source["path"];
	        this.request = this.convertValues(source["request"], HttpRequest);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Assertion {
	    enabled: boolean;
	    target: string;
	    operator: string;
	    value: string;
	
	    static createFrom(source: any = {}) {
	        return new Assertion(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.target = source["target"];
	        this.operator = source["operator"];
	        this.value = source["value"];
	    }
	}
	export class AuthConfig {
	    type: string;
	    token: string;
	    username: string;
	    password: string;
	    keyName: string;
	    keyValue: string;
	    keyIn: string;
	    oauth2ProfileId?: string;
	    oauth2GrantType: string;
	    oauth2TokenURL: string;
	    oauth2AuthURL: string;
	    oauth2DeviceAuthURL: string;
	    oauth2RedirectURL: string;
	    oauth2ClientID: string;
	    oauth2Secret: string;
	    oauth2Scope: string;
	    oauth2Audience: string;
	    oauth2UsePKCE: boolean;
	    oauth2RefreshToken: string;
	    oauth2InsecureSkipVerify: boolean;
	    oauth2Username: string;
	    oauth2Password: string;
	    oauth2ClientAuth: string;
	    oauth2AssertionAlgorithm: string;
	    oauth2AssertionPrivateKey: string;
	    oauth2AssertionKeyID: string;
	    oauth2AssertionAudience: string;
	    awsAccessKey: string;
	    awsSecretKey: string;
	    awsSessionToken: string;
	    awsRegion: string;
	    awsService: string;
	    oauth1ConsumerKey: string;
	    oauth1ConsumerSecret: string;
	    oauth1Token: string;
	    oauth1TokenSecret: string;
	    oauth1SignatureMethod: string;
	    oauth1PrivateKey: string;
	    oauth1Realm: string;
	    oauth1Callback: string;
	    oauth1Verifier: string;
	    oauth1Timestamp: string;
	    oauth1Nonce: string;
	    oauth1Version: string;
	    oauth1AddTo: string;
	    oauth1IncludeBodyHash: boolean;
	    oauth1AddEmptyParams: boolean;
	    jwtAlgorithm: string;
	    jwtSecret: string;
	    jwtSecretBase64: boolean;
	    jwtPrivateKey: string;
	    jwtPayload: string;
	    jwtHeaders: string;
	    jwtExpiresIn: string;
	    jwtAddTo: string;
	    jwtHeaderPrefix: string;
	    jwtQueryParam: string;
	    natsSeed: string;
	    natsCredentials: string;
	
	    static createFrom(source: any = {}) {
	        return new AuthConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.token = source["token"];
	        this.username = source["username"];
	        this.password = source["password"];
	        this.keyName = source["keyName"];
	        this.keyValue = source["keyValue"];
	        this.keyIn = source["keyIn"];
	        this.oauth2ProfileId = source["oauth2ProfileId"];
	        this.oauth2GrantType = source["oauth2GrantType"];
	        this.oauth2TokenURL = source["oauth2TokenURL"];
	        this.oauth2AuthURL = source["oauth2AuthURL"];
	        this.oauth2DeviceAuthURL = source["oauth2DeviceAuthURL"];
	        this.oauth2RedirectURL = source["oauth2RedirectURL"];
	        this.oauth2ClientID = source["oauth2ClientID"];
	        this.oauth2Secret = source["oauth2Secret"];
	        this.oauth2Scope = source["oauth2Scope"];
	        this.oauth2Audience = source["oauth2Audience"];
	        this.oauth2UsePKCE = source["oauth2UsePKCE"];
	        this.oauth2RefreshToken = source["oauth2RefreshToken"];
	        this.oauth2InsecureSkipVerify = source["oauth2InsecureSkipVerify"];
	        this.oauth2Username = source["oauth2Username"];
	        this.oauth2Password = source["oauth2Password"];
	        this.oauth2ClientAuth = source["oauth2ClientAuth"];
	        this.oauth2AssertionAlgorithm = source["oauth2AssertionAlgorithm"];
	        this.oauth2AssertionPrivateKey = source["oauth2AssertionPrivateKey"];
	        this.oauth2AssertionKeyID = source["oauth2AssertionKeyID"];
	        this.oauth2AssertionAudience = source["oauth2AssertionAudience"];
	        this.awsAccessKey = source["awsAccessKey"];
	        this.awsSecretKey = source["awsSecretKey"];
	        this.awsSessionToken = source["awsSessionToken"];
	        this.awsRegion = source["awsRegion"];
	        this.awsService = source["awsService"];
	        this.oauth1ConsumerKey = source["oauth1ConsumerKey"];
	        this.oauth1ConsumerSecret = source["oauth1ConsumerSecret"];
	        this.oauth1Token = source["oauth1Token"];
	        this.oauth1TokenSecret = source["oauth1TokenSecret"];
	        this.oauth1SignatureMethod = source["oauth1SignatureMethod"];
	        this.oauth1PrivateKey = source["oauth1PrivateKey"];
	        this.oauth1Realm = source["oauth1Realm"];
	        this.oauth1Callback = source["oauth1Callback"];
	        this.oauth1Verifier = source["oauth1Verifier"];
	        this.oauth1Timestamp = source["oauth1Timestamp"];
	        this.oauth1Nonce = source["oauth1Nonce"];
	        this.oauth1Version = source["oauth1Version"];
	        this.oauth1AddTo = source["oauth1AddTo"];
	        this.oauth1IncludeBodyHash = source["oauth1IncludeBodyHash"];
	        this.oauth1AddEmptyParams = source["oauth1AddEmptyParams"];
	        this.jwtAlgorithm = source["jwtAlgorithm"];
	        this.jwtSecret = source["jwtSecret"];
	        this.jwtSecretBase64 = source["jwtSecretBase64"];
	        this.jwtPrivateKey = source["jwtPrivateKey"];
	        this.jwtPayload = source["jwtPayload"];
	        this.jwtHeaders = source["jwtHeaders"];
	        this.jwtExpiresIn = source["jwtExpiresIn"];
	        this.jwtAddTo = source["jwtAddTo"];
	        this.jwtHeaderPrefix = source["jwtHeaderPrefix"];
	        this.jwtQueryParam = source["jwtQueryParam"];
	        this.natsSeed = source["natsSeed"];
	        this.natsCredentials = source["natsCredentials"];
	    }
	}
	export class SpecSource {
	    name: string;
	    kind?: string;
	    git?: string;
	    url?: string;
	    file?: string;
	    follow?: string;
	    branch?: string;
	    path?: string;
	    version?: string;
	    protoPaths?: string[];
	    headers?: KeyValue[];
	    skipTlsVerification?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SpecSource(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.kind = source["kind"];
	        this.git = source["git"];
	        this.url = source["url"];
	        this.file = source["file"];
	        this.follow = source["follow"];
	        this.branch = source["branch"];
	        this.path = source["path"];
	        this.version = source["version"];
	        this.protoPaths = source["protoPaths"];
	        this.headers = this.convertValues(source["headers"], KeyValue);
	        this.skipTlsVerification = source["skipTlsVerification"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SchemaRegistry {
	    url: string;
	    auth?: string;
	    user?: string;
	    password?: string;
	
	    static createFrom(source: any = {}) {
	        return new SchemaRegistry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.auth = source["auth"];
	        this.user = source["user"];
	        this.password = source["password"];
	    }
	}
	export class AmqpRequest {
	    mode?: string;
	    exchange?: string;
	    routingKey?: string;
	    format?: string;
	    transient?: boolean;
	    contentType?: string;
	    messageId?: string;
	    correlationId?: string;
	    messageType?: string;
	    expiration?: string;
	    priority?: string;
	    appId?: string;
	    source?: string;
	    bindingKeys?: string[];
	    queue?: string;
	    read?: string;
	    stopAfter?: string;
	    stopValue?: string;
	    stopField?: string;
	    queuePrefix?: string;
	    onMessage?: string;
	
	    static createFrom(source: any = {}) {
	        return new AmqpRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mode = source["mode"];
	        this.exchange = source["exchange"];
	        this.routingKey = source["routingKey"];
	        this.format = source["format"];
	        this.transient = source["transient"];
	        this.contentType = source["contentType"];
	        this.messageId = source["messageId"];
	        this.correlationId = source["correlationId"];
	        this.messageType = source["messageType"];
	        this.expiration = source["expiration"];
	        this.priority = source["priority"];
	        this.appId = source["appId"];
	        this.source = source["source"];
	        this.bindingKeys = source["bindingKeys"];
	        this.queue = source["queue"];
	        this.read = source["read"];
	        this.stopAfter = source["stopAfter"];
	        this.stopValue = source["stopValue"];
	        this.stopField = source["stopField"];
	        this.queuePrefix = source["queuePrefix"];
	        this.onMessage = source["onMessage"];
	    }
	}
	export class NatsRequest {
	    mode?: string;
	    subject?: string;
	    format?: string;
	    schemaPath?: string;
	    schemaMessage?: string;
	    replyMessage?: string;
	    replies?: string;
	    replyWaitMs?: string;
	    jetstream?: boolean;
	    messageId?: string;
	    source?: string;
	    subjects?: string[];
	    queueGroup?: string;
	    stream?: string;
	    startFrom?: string;
	    startValue?: string;
	    stopAfter?: string;
	    stopValue?: string;
	    stopField?: string;
	    inboxPrefix?: string;
	    handshakeFirst?: boolean;
	    onMessage?: string;
	
	    static createFrom(source: any = {}) {
	        return new NatsRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mode = source["mode"];
	        this.subject = source["subject"];
	        this.format = source["format"];
	        this.schemaPath = source["schemaPath"];
	        this.schemaMessage = source["schemaMessage"];
	        this.replyMessage = source["replyMessage"];
	        this.replies = source["replies"];
	        this.replyWaitMs = source["replyWaitMs"];
	        this.jetstream = source["jetstream"];
	        this.messageId = source["messageId"];
	        this.source = source["source"];
	        this.subjects = source["subjects"];
	        this.queueGroup = source["queueGroup"];
	        this.stream = source["stream"];
	        this.startFrom = source["startFrom"];
	        this.startValue = source["startValue"];
	        this.stopAfter = source["stopAfter"];
	        this.stopValue = source["stopValue"];
	        this.stopField = source["stopField"];
	        this.inboxPrefix = source["inboxPrefix"];
	        this.handshakeFirst = source["handshakeFirst"];
	        this.onMessage = source["onMessage"];
	    }
	}
	export class MqttWill {
	    enabled?: boolean;
	    topic?: string;
	    payload?: string;
	    format?: string;
	    qos?: number;
	    retain?: boolean;
	    delayInterval?: string;
	    properties?: MqttPublishProperties;
	
	    static createFrom(source: any = {}) {
	        return new MqttWill(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.topic = source["topic"];
	        this.payload = source["payload"];
	        this.format = source["format"];
	        this.qos = source["qos"];
	        this.retain = source["retain"];
	        this.delayInterval = source["delayInterval"];
	        this.properties = this.convertValues(source["properties"], MqttPublishProperties);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MqttConnectProperties {
	    sessionExpiryInterval?: string;
	    receiveMaximum?: string;
	    maximumPacketSize?: string;
	    topicAliasMaximum?: string;
	    requestResponseInformation?: boolean;
	    requestProblemInformation?: boolean;
	    userProperties?: KeyValue[];
	
	    static createFrom(source: any = {}) {
	        return new MqttConnectProperties(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sessionExpiryInterval = source["sessionExpiryInterval"];
	        this.receiveMaximum = source["receiveMaximum"];
	        this.maximumPacketSize = source["maximumPacketSize"];
	        this.topicAliasMaximum = source["topicAliasMaximum"];
	        this.requestResponseInformation = source["requestResponseInformation"];
	        this.requestProblemInformation = source["requestProblemInformation"];
	        this.userProperties = this.convertValues(source["userProperties"], KeyValue);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MqttPublishProperties {
	    contentType?: string;
	    responseTopic?: string;
	    correlationData?: string;
	    messageExpiryInterval?: string;
	    topicAlias?: string;
	    payloadFormatIndicator?: boolean;
	    userProperties?: KeyValue[];
	
	    static createFrom(source: any = {}) {
	        return new MqttPublishProperties(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.contentType = source["contentType"];
	        this.responseTopic = source["responseTopic"];
	        this.correlationData = source["correlationData"];
	        this.messageExpiryInterval = source["messageExpiryInterval"];
	        this.topicAlias = source["topicAlias"];
	        this.payloadFormatIndicator = source["payloadFormatIndicator"];
	        this.userProperties = this.convertValues(source["userProperties"], KeyValue);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MqttTopic {
	    name: string;
	    qos: number;
	    enabled: boolean;
	    description?: string;
	    noLocal?: boolean;
	    retainAsPublished?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new MqttTopic(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.qos = source["qos"];
	        this.enabled = source["enabled"];
	        this.description = source["description"];
	        this.noLocal = source["noLocal"];
	        this.retainAsPublished = source["retainAsPublished"];
	    }
	}
	export class MqttRequest {
	    version?: string;
	    clientId?: string;
	    cleanSession: boolean;
	    keepAliveSec?: number;
	    connectTimeoutMs?: number;
	    autoReconnect?: boolean;
	    topic?: string;
	    qos?: number;
	    retain?: boolean;
	    format?: string;
	    topics?: MqttTopic[];
	    properties?: MqttPublishProperties;
	    connectProperties?: MqttConnectProperties;
	    will?: MqttWill;
	
	    static createFrom(source: any = {}) {
	        return new MqttRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.clientId = source["clientId"];
	        this.cleanSession = source["cleanSession"];
	        this.keepAliveSec = source["keepAliveSec"];
	        this.connectTimeoutMs = source["connectTimeoutMs"];
	        this.autoReconnect = source["autoReconnect"];
	        this.topic = source["topic"];
	        this.qos = source["qos"];
	        this.retain = source["retain"];
	        this.format = source["format"];
	        this.topics = this.convertValues(source["topics"], MqttTopic);
	        this.properties = this.convertValues(source["properties"], MqttPublishProperties);
	        this.connectProperties = this.convertValues(source["connectProperties"], MqttConnectProperties);
	        this.will = this.convertValues(source["will"], MqttWill);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class KafkaTopic {
	    schemaPath?: string;
	    name: string;
	    partitions?: string;
	    startOffset?: string;
	    endOffset?: string;
	    schemaMessage?: string;
	    keySchemaPath?: string;
	    keySchemaMessage?: string;
	
	    static createFrom(source: any = {}) {
	        return new KafkaTopic(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.schemaPath = source["schemaPath"];
	        this.name = source["name"];
	        this.partitions = source["partitions"];
	        this.startOffset = source["startOffset"];
	        this.endOffset = source["endOffset"];
	        this.schemaMessage = source["schemaMessage"];
	        this.keySchemaPath = source["keySchemaPath"];
	        this.keySchemaMessage = source["keySchemaMessage"];
	    }
	}
	export class KafkaRequest {
	    onMessage?: string;
	    schemaPath?: string;
	    timestamp?: string;
	    mode?: string;
	    topic?: string;
	    topics?: KafkaTopic[];
	    keyFormat?: string;
	    key?: string;
	    partition?: string;
	    format?: string;
	    acks?: string;
	    compression?: string;
	    tls?: boolean;
	    mechanism?: string;
	    startFrom?: string;
	    startValue?: string;
	    stopAfter?: string;
	    stopValue?: string;
	    stopField?: string;
	    schemaSource?: string;
	    schemaSubject?: string;
	    schemaVersion?: string;
	    schemaMessage?: string;
	    keySchemaSource?: string;
	    keySchemaPath?: string;
	    keySchemaSubject?: string;
	    keySchemaVersion?: string;
	    keySchemaMessage?: string;
	
	    static createFrom(source: any = {}) {
	        return new KafkaRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.onMessage = source["onMessage"];
	        this.schemaPath = source["schemaPath"];
	        this.timestamp = source["timestamp"];
	        this.mode = source["mode"];
	        this.topic = source["topic"];
	        this.topics = this.convertValues(source["topics"], KafkaTopic);
	        this.keyFormat = source["keyFormat"];
	        this.key = source["key"];
	        this.partition = source["partition"];
	        this.format = source["format"];
	        this.acks = source["acks"];
	        this.compression = source["compression"];
	        this.tls = source["tls"];
	        this.mechanism = source["mechanism"];
	        this.startFrom = source["startFrom"];
	        this.startValue = source["startValue"];
	        this.stopAfter = source["stopAfter"];
	        this.stopValue = source["stopValue"];
	        this.stopField = source["stopField"];
	        this.schemaSource = source["schemaSource"];
	        this.schemaSubject = source["schemaSubject"];
	        this.schemaVersion = source["schemaVersion"];
	        this.schemaMessage = source["schemaMessage"];
	        this.keySchemaSource = source["keySchemaSource"];
	        this.keySchemaPath = source["keySchemaPath"];
	        this.keySchemaSubject = source["keySchemaSubject"];
	        this.keySchemaVersion = source["keySchemaVersion"];
	        this.keySchemaMessage = source["keySchemaMessage"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class HttpRequest {
	    kafkaStreamId?: string;
	    kafka?: KafkaRequest;
	    mqtt?: MqttRequest;
	    natsStreamId?: string;
	    nats?: NatsRequest;
	    amqpStreamId?: string;
	    amqp?: AmqpRequest;
	    schemaRegistry?: SchemaRegistry;
	    specs?: Record<string, SpecSource>;
	    requestId: string;
	    workspaceId: string;
	    method: string;
	    url: string;
	    params: KeyValue[];
	    pathParams: KeyValue[];
	    headers: KeyValue[];
	    auth: AuthConfig;
	    bodyType: string;
	    body: string;
	    bodyFilePath: string;
	    formData: KeyValue[];
	    preRequestScript: string;
	    testScript: string;
	    assertions?: Assertion[];
	    followRedirects: boolean;
	    timeoutMs: number;
	    name: string;
	    scriptTimeoutMs: number;
	    allowSendRequest: boolean;
	    collectionId?: string;
	    linkedRequests?: LinkedRequest[];
	    iteration?: number;
	    iterationCount?: number;
	    httpVersion: string;
	    enableSSLVerification: boolean;
	    followOriginalMethod: boolean;
	    followAuthorizationHeader: boolean;
	    removeRefererHeader: boolean;
	    encodeUrlAutomatically: boolean;
	    disableCookieJar: boolean;
	    maxRedirects: number;
	    compressRequestBody?: boolean;
	    hostOverrides?: string;
	    wholeBody?: boolean;
	    secretEnvironmentKeys: string[];
	    secretEnvironmentValues: string[];
	    collectionVariables: Record<string, string>;
	    requestVariables?: Record<string, string>;
	    postResponseVars?: KeyValue[];
	    scriptEnvironment?: Record<string, string>;
	    scriptVariables?: Record<string, string>;
	    iterationData?: Record<string, string>;
	    resolveTemplates?: boolean;
	    templateValues?: Record<string, string>;
	    graphql?: GraphQLPayload;
	    graphqlSubscription?: boolean;
	    graphqlConnectionPayload?: string;
	    proxyUrl: string;
	    proxyMode: string;
	    proxyBypass: string;
	    clientCertPath: string;
	    clientKeyPath: string;
	    clientKeyPassword: string;
	    browserEmulation: boolean;
	    browserOrigin: string;
	    browserWithCredentials: boolean;
	    browserEnforceCORS: boolean;
	    browserEnforceCSP: boolean;
	    browserCSP: string;
	    wsHandshakeTimeoutMs: number;
	    wsReconnectAttempts: number;
	    wsReconnectIntervalMs: number;
	    wsMaxMessageSizeMb: number;
	    wsKeepAliveIntervalMs: number;
	    sioClientVersion: string;
	    sioPath: string;
	    sioNamespace: string;
	    sioListenEvents: string[];
	    sseDisableReconnect: boolean;
	    sseReconnectIntervalMs: number;
	    mcpProtocolVersion: string;
	    mcpMethod: string;
	    mcpName: string;
	    mcpArguments: string;
	    mcpCursor: string;
	    mcpInputResponses: string;
	    mcpRequestState: string;
	    mcpInputSchema: string;
	    mcpOutputSchema: string;
	    mcpTransport?: string;
	    mcpRequestId?: string;
	    mcpCommand?: string;
	    mcpEnv?: KeyValue[];
	
	    static createFrom(source: any = {}) {
	        return new HttpRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kafkaStreamId = source["kafkaStreamId"];
	        this.kafka = this.convertValues(source["kafka"], KafkaRequest);
	        this.mqtt = this.convertValues(source["mqtt"], MqttRequest);
	        this.natsStreamId = source["natsStreamId"];
	        this.nats = this.convertValues(source["nats"], NatsRequest);
	        this.amqpStreamId = source["amqpStreamId"];
	        this.amqp = this.convertValues(source["amqp"], AmqpRequest);
	        this.schemaRegistry = this.convertValues(source["schemaRegistry"], SchemaRegistry);
	        this.specs = this.convertValues(source["specs"], SpecSource, true);
	        this.requestId = source["requestId"];
	        this.workspaceId = source["workspaceId"];
	        this.method = source["method"];
	        this.url = source["url"];
	        this.params = this.convertValues(source["params"], KeyValue);
	        this.pathParams = this.convertValues(source["pathParams"], KeyValue);
	        this.headers = this.convertValues(source["headers"], KeyValue);
	        this.auth = this.convertValues(source["auth"], AuthConfig);
	        this.bodyType = source["bodyType"];
	        this.body = source["body"];
	        this.bodyFilePath = source["bodyFilePath"];
	        this.formData = this.convertValues(source["formData"], KeyValue);
	        this.preRequestScript = source["preRequestScript"];
	        this.testScript = source["testScript"];
	        this.assertions = this.convertValues(source["assertions"], Assertion);
	        this.followRedirects = source["followRedirects"];
	        this.timeoutMs = source["timeoutMs"];
	        this.name = source["name"];
	        this.scriptTimeoutMs = source["scriptTimeoutMs"];
	        this.allowSendRequest = source["allowSendRequest"];
	        this.collectionId = source["collectionId"];
	        this.linkedRequests = this.convertValues(source["linkedRequests"], LinkedRequest);
	        this.iteration = source["iteration"];
	        this.iterationCount = source["iterationCount"];
	        this.httpVersion = source["httpVersion"];
	        this.enableSSLVerification = source["enableSSLVerification"];
	        this.followOriginalMethod = source["followOriginalMethod"];
	        this.followAuthorizationHeader = source["followAuthorizationHeader"];
	        this.removeRefererHeader = source["removeRefererHeader"];
	        this.encodeUrlAutomatically = source["encodeUrlAutomatically"];
	        this.disableCookieJar = source["disableCookieJar"];
	        this.maxRedirects = source["maxRedirects"];
	        this.compressRequestBody = source["compressRequestBody"];
	        this.hostOverrides = source["hostOverrides"];
	        this.wholeBody = source["wholeBody"];
	        this.secretEnvironmentKeys = source["secretEnvironmentKeys"];
	        this.secretEnvironmentValues = source["secretEnvironmentValues"];
	        this.collectionVariables = source["collectionVariables"];
	        this.requestVariables = source["requestVariables"];
	        this.postResponseVars = this.convertValues(source["postResponseVars"], KeyValue);
	        this.scriptEnvironment = source["scriptEnvironment"];
	        this.scriptVariables = source["scriptVariables"];
	        this.iterationData = source["iterationData"];
	        this.resolveTemplates = source["resolveTemplates"];
	        this.templateValues = source["templateValues"];
	        this.graphql = this.convertValues(source["graphql"], GraphQLPayload);
	        this.graphqlSubscription = source["graphqlSubscription"];
	        this.graphqlConnectionPayload = source["graphqlConnectionPayload"];
	        this.proxyUrl = source["proxyUrl"];
	        this.proxyMode = source["proxyMode"];
	        this.proxyBypass = source["proxyBypass"];
	        this.clientCertPath = source["clientCertPath"];
	        this.clientKeyPath = source["clientKeyPath"];
	        this.clientKeyPassword = source["clientKeyPassword"];
	        this.browserEmulation = source["browserEmulation"];
	        this.browserOrigin = source["browserOrigin"];
	        this.browserWithCredentials = source["browserWithCredentials"];
	        this.browserEnforceCORS = source["browserEnforceCORS"];
	        this.browserEnforceCSP = source["browserEnforceCSP"];
	        this.browserCSP = source["browserCSP"];
	        this.wsHandshakeTimeoutMs = source["wsHandshakeTimeoutMs"];
	        this.wsReconnectAttempts = source["wsReconnectAttempts"];
	        this.wsReconnectIntervalMs = source["wsReconnectIntervalMs"];
	        this.wsMaxMessageSizeMb = source["wsMaxMessageSizeMb"];
	        this.wsKeepAliveIntervalMs = source["wsKeepAliveIntervalMs"];
	        this.sioClientVersion = source["sioClientVersion"];
	        this.sioPath = source["sioPath"];
	        this.sioNamespace = source["sioNamespace"];
	        this.sioListenEvents = source["sioListenEvents"];
	        this.sseDisableReconnect = source["sseDisableReconnect"];
	        this.sseReconnectIntervalMs = source["sseReconnectIntervalMs"];
	        this.mcpProtocolVersion = source["mcpProtocolVersion"];
	        this.mcpMethod = source["mcpMethod"];
	        this.mcpName = source["mcpName"];
	        this.mcpArguments = source["mcpArguments"];
	        this.mcpCursor = source["mcpCursor"];
	        this.mcpInputResponses = source["mcpInputResponses"];
	        this.mcpRequestState = source["mcpRequestState"];
	        this.mcpInputSchema = source["mcpInputSchema"];
	        this.mcpOutputSchema = source["mcpOutputSchema"];
	        this.mcpTransport = source["mcpTransport"];
	        this.mcpRequestId = source["mcpRequestId"];
	        this.mcpCommand = source["mcpCommand"];
	        this.mcpEnv = this.convertValues(source["mcpEnv"], KeyValue);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AiRequest {
	    http: HttpRequest;
	    provider: string;
	    model: string;
	    system: string;
	    messages: AiMessage[];
	    settings: AiSettings;
	    toolServers: AiToolServer[];
	    maxSteps: number;
	    turnId?: string;
	    connectionId?: string;
	    kurloTools?: boolean;
	    kurloEnvironment?: string;
	
	    static createFrom(source: any = {}) {
	        return new AiRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.http = this.convertValues(source["http"], HttpRequest);
	        this.provider = source["provider"];
	        this.model = source["model"];
	        this.system = source["system"];
	        this.messages = this.convertValues(source["messages"], AiMessage);
	        this.settings = this.convertValues(source["settings"], AiSettings);
	        this.toolServers = this.convertValues(source["toolServers"], AiToolServer);
	        this.maxSteps = source["maxSteps"];
	        this.turnId = source["turnId"];
	        this.connectionId = source["connectionId"];
	        this.kurloTools = source["kurloTools"];
	        this.kurloEnvironment = source["kurloEnvironment"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AiToolInfo {
	    name: string;
	    originalName: string;
	    server: string;
	    description?: string;
	
	    static createFrom(source: any = {}) {
	        return new AiToolInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.originalName = source["originalName"];
	        this.server = source["server"];
	        this.description = source["description"];
	    }
	}
	export class AiResponse {
	    steps: AiStep[];
	    messages: AiMessage[];
	    text: string;
	    stopReason: string;
	    usage: AiUsage;
	    hasUsage: boolean;
	    firstTokenMs: number;
	    durationMs: number;
	    tools: AiToolInfo[];
	    warnings: string[];
	    error?: string;
	    http: HttpResponse;
	
	    static createFrom(source: any = {}) {
	        return new AiResponse(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.steps = this.convertValues(source["steps"], AiStep);
	        this.messages = this.convertValues(source["messages"], AiMessage);
	        this.text = source["text"];
	        this.stopReason = source["stopReason"];
	        this.usage = this.convertValues(source["usage"], AiUsage);
	        this.hasUsage = source["hasUsage"];
	        this.firstTokenMs = source["firstTokenMs"];
	        this.durationMs = source["durationMs"];
	        this.tools = this.convertValues(source["tools"], AiToolInfo);
	        this.warnings = source["warnings"];
	        this.error = source["error"];
	        this.http = this.convertValues(source["http"], HttpResponse);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	
	
	export class AmqpBroker {
	    product: string;
	    version: string;
	    cluster?: string;
	
	    static createFrom(source: any = {}) {
	        return new AmqpBroker(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.product = source["product"];
	        this.version = source["version"];
	        this.cluster = source["cluster"];
	    }
	}
	
	export class AppInfo {
	    name: string;
	    version: string;
	    runtime: string;
	    goVersion: string;
	    packaged: boolean;
	    updatesDisabled?: boolean;
	    updatesDisabledSource?: string;
	    updateMirror?: string;
	    updateMirrorSource?: string;
	    updateMirrorError?: string;
	
	    static createFrom(source: any = {}) {
	        return new AppInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.version = source["version"];
	        this.runtime = source["runtime"];
	        this.goVersion = source["goVersion"];
	        this.packaged = source["packaged"];
	        this.updatesDisabled = source["updatesDisabled"];
	        this.updatesDisabledSource = source["updatesDisabledSource"];
	        this.updateMirror = source["updateMirror"];
	        this.updateMirrorSource = source["updateMirrorSource"];
	        this.updateMirrorError = source["updateMirrorError"];
	    }
	}
	
	
	export class CertificateInfo {
	    subject: string;
	    issuer: string;
	    expiresAt: string;
	    expired?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CertificateInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.subject = source["subject"];
	        this.issuer = source["issuer"];
	        this.expiresAt = source["expiresAt"];
	        this.expired = source["expired"];
	    }
	}
	export class CertificateFileInfo {
	    path: string;
	    source: string;
	    certificates: CertificateInfo[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CertificateFileInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.source = source["source"];
	        this.certificates = this.convertValues(source["certificates"], CertificateInfo);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class CodexRateWindow {
	    usedPercent: number;
	    windowDurationMins?: number;
	    resetsAt?: number;
	
	    static createFrom(source: any = {}) {
	        return new CodexRateWindow(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.usedPercent = source["usedPercent"];
	        this.windowDurationMins = source["windowDurationMins"];
	        this.resetsAt = source["resetsAt"];
	    }
	}
	export class CodexRateLimit {
	    limitId?: string;
	    limitName?: string;
	    primary?: CodexRateWindow;
	    secondary?: CodexRateWindow;
	
	    static createFrom(source: any = {}) {
	        return new CodexRateLimit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.limitId = source["limitId"];
	        this.limitName = source["limitName"];
	        this.primary = this.convertValues(source["primary"], CodexRateWindow);
	        this.secondary = this.convertValues(source["secondary"], CodexRateWindow);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ClaudeConnection {
	    path: string;
	    model: string;
	    defaultModel?: string;
	    rateLimit?: CodexRateLimit;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeConnection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.model = source["model"];
	        this.defaultModel = source["defaultModel"];
	        this.rateLimit = this.convertValues(source["rateLimit"], CodexRateLimit);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ClaudeStatus {
	    installed: boolean;
	    connected: boolean;
	    authenticated: boolean;
	    path: string;
	    version: string;
	    account: string;
	    authMethod: string;
	    model: string;
	    models: AiConnectionModel[];
	    defaultModel?: string;
	    rateLimits?: CodexRateLimit[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.installed = source["installed"];
	        this.connected = source["connected"];
	        this.authenticated = source["authenticated"];
	        this.path = source["path"];
	        this.version = source["version"];
	        this.account = source["account"];
	        this.authMethod = source["authMethod"];
	        this.model = source["model"];
	        this.models = this.convertValues(source["models"], AiConnectionModel);
	        this.defaultModel = source["defaultModel"];
	        this.rateLimits = this.convertValues(source["rateLimits"], CodexRateLimit);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CodexConnection {
	    path: string;
	    model: string;
	
	    static createFrom(source: any = {}) {
	        return new CodexConnection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.model = source["model"];
	    }
	}
	
	
	export class CodexStatus {
	    rateLimits?: CodexRateLimit[];
	    installed: boolean;
	    connected: boolean;
	    authenticated: boolean;
	    path: string;
	    version: string;
	    account: string;
	    authType: string;
	    model: string;
	    models: AiConnectionModel[];
	    authUrl: string;
	    waiting: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CodexStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.rateLimits = this.convertValues(source["rateLimits"], CodexRateLimit);
	        this.installed = source["installed"];
	        this.connected = source["connected"];
	        this.authenticated = source["authenticated"];
	        this.path = source["path"];
	        this.version = source["version"];
	        this.account = source["account"];
	        this.authType = source["authType"];
	        this.model = source["model"];
	        this.models = this.convertValues(source["models"], AiConnectionModel);
	        this.authUrl = source["authUrl"];
	        this.waiting = source["waiting"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class Cookie {
	    name: string;
	    value: string;
	    domain: string;
	    path: string;
	    expiresAt: number;
	    session: boolean;
	    secure: boolean;
	    httpOnly: boolean;
	    sameSite: string;
	    hostOnly: boolean;
	    createdAt: number;
	    updatedAt: number;
	
	    static createFrom(source: any = {}) {
	        return new Cookie(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.value = source["value"];
	        this.domain = source["domain"];
	        this.path = source["path"];
	        this.expiresAt = source["expiresAt"];
	        this.session = source["session"];
	        this.secure = source["secure"];
	        this.httpOnly = source["httpOnly"];
	        this.sameSite = source["sameSite"];
	        this.hostOnly = source["hostOnly"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	}
	export class CookieJarResult {
	    cookies: Cookie[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CookieJarResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.cookies = this.convertValues(source["cookies"], Cookie);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CookieSyncConfig {
	    enabled: boolean;
	    port: number;
	    domains: string[];
	
	    static createFrom(source: any = {}) {
	        return new CookieSyncConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.port = source["port"];
	        this.domains = source["domains"];
	    }
	}
	export class CookieSyncLog {
	    id: string;
	    timestamp: number;
	    browser: string;
	    domain: string;
	    accepted: number;
	    skipped: number;
	    removed: number;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new CookieSyncLog(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.timestamp = source["timestamp"];
	        this.browser = source["browser"];
	        this.domain = source["domain"];
	        this.accepted = source["accepted"];
	        this.skipped = source["skipped"];
	        this.removed = source["removed"];
	        this.message = source["message"];
	    }
	}
	export class CookieSyncPairRequest {
	    id: string;
	    browser: string;
	    extensionId: string;
	    code: string;
	    requestedAt: number;
	    expiresAt: number;
	
	    static createFrom(source: any = {}) {
	        return new CookieSyncPairRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.browser = source["browser"];
	        this.extensionId = source["extensionId"];
	        this.code = source["code"];
	        this.requestedAt = source["requestedAt"];
	        this.expiresAt = source["expiresAt"];
	    }
	}
	export class CookieSyncStatus {
	    enabled: boolean;
	    running: boolean;
	    port: number;
	    url: string;
	    pairingCode: string;
	    domains: string[];
	    paired: boolean;
	    connected: boolean;
	    browser: string;
	    extensionVersion?: string;
	    unreadable: string[];
	    lastContactAt: number;
	    lastSyncAt: number;
	    lastSyncCount: number;
	    syncedTotal: number;
	    pending: CookieSyncPairRequest;
	    log: CookieSyncLog[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CookieSyncStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.running = source["running"];
	        this.port = source["port"];
	        this.url = source["url"];
	        this.pairingCode = source["pairingCode"];
	        this.domains = source["domains"];
	        this.paired = source["paired"];
	        this.connected = source["connected"];
	        this.browser = source["browser"];
	        this.extensionVersion = source["extensionVersion"];
	        this.unreadable = source["unreadable"];
	        this.lastContactAt = source["lastContactAt"];
	        this.lastSyncAt = source["lastSyncAt"];
	        this.lastSyncCount = source["lastSyncCount"];
	        this.syncedTotal = source["syncedTotal"];
	        this.pending = this.convertValues(source["pending"], CookieSyncPairRequest);
	        this.log = this.convertValues(source["log"], CookieSyncLog);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class GrpcMessage {
	    index: number;
	    direction?: string;
	    body: string;
	    size: number;
	    timestamp: number;
	
	    static createFrom(source: any = {}) {
	        return new GrpcMessage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.index = source["index"];
	        this.direction = source["direction"];
	        this.body = source["body"];
	        this.size = source["size"];
	        this.timestamp = source["timestamp"];
	    }
	}
	export class GrpcMethodInfo {
	    fullName: string;
	    service: string;
	    name: string;
	    requestType: string;
	    responseType: string;
	    exampleMessage: string;
	    clientStreaming: boolean;
	    serverStreaming: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GrpcMethodInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.fullName = source["fullName"];
	        this.service = source["service"];
	        this.name = source["name"];
	        this.requestType = source["requestType"];
	        this.responseType = source["responseType"];
	        this.exampleMessage = source["exampleMessage"];
	        this.clientStreaming = source["clientStreaming"];
	        this.serverStreaming = source["serverStreaming"];
	    }
	}
	export class GrpcRequest {
	    requestId: string;
	    workspaceId?: string;
	    target: string;
	    fullMethod: string;
	    message: string;
	    interactive?: boolean;
	    metadata: KeyValue[];
	    auth: AuthConfig;
	    useReflection: boolean;
	    protoFilePath: string;
	    protoImportPaths: string[];
	    specs?: Record<string, SpecSource>;
	    useTls: boolean;
	    enableSSLVerification: boolean;
	    serverName: string;
	    clientCertPath: string;
	    clientKeyPath: string;
	    clientKeyPassword: string;
	    includeDefaultValues: boolean;
	    maxResponseMessageSizeMb: number;
	    timeoutMs: number;
	    preRequestScript: string;
	    testScript: string;
	    name: string;
	    scriptTimeoutMs: number;
	    allowSendRequest: boolean;
	    secretEnvironmentKeys: string[];
	    secretEnvironmentValues: string[];
	    collectionVariables: Record<string, string>;
	    requestVariables?: Record<string, string>;
	    scriptEnvironment?: Record<string, string>;
	    scriptVariables?: Record<string, string>;
	    iterationData?: Record<string, string>;
	    iteration?: number;
	    iterationCount?: number;
	
	    static createFrom(source: any = {}) {
	        return new GrpcRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.requestId = source["requestId"];
	        this.workspaceId = source["workspaceId"];
	        this.target = source["target"];
	        this.fullMethod = source["fullMethod"];
	        this.message = source["message"];
	        this.interactive = source["interactive"];
	        this.metadata = this.convertValues(source["metadata"], KeyValue);
	        this.auth = this.convertValues(source["auth"], AuthConfig);
	        this.useReflection = source["useReflection"];
	        this.protoFilePath = source["protoFilePath"];
	        this.protoImportPaths = source["protoImportPaths"];
	        this.specs = this.convertValues(source["specs"], SpecSource, true);
	        this.useTls = source["useTls"];
	        this.enableSSLVerification = source["enableSSLVerification"];
	        this.serverName = source["serverName"];
	        this.clientCertPath = source["clientCertPath"];
	        this.clientKeyPath = source["clientKeyPath"];
	        this.clientKeyPassword = source["clientKeyPassword"];
	        this.includeDefaultValues = source["includeDefaultValues"];
	        this.maxResponseMessageSizeMb = source["maxResponseMessageSizeMb"];
	        this.timeoutMs = source["timeoutMs"];
	        this.preRequestScript = source["preRequestScript"];
	        this.testScript = source["testScript"];
	        this.name = source["name"];
	        this.scriptTimeoutMs = source["scriptTimeoutMs"];
	        this.allowSendRequest = source["allowSendRequest"];
	        this.secretEnvironmentKeys = source["secretEnvironmentKeys"];
	        this.secretEnvironmentValues = source["secretEnvironmentValues"];
	        this.collectionVariables = source["collectionVariables"];
	        this.requestVariables = source["requestVariables"];
	        this.scriptEnvironment = source["scriptEnvironment"];
	        this.scriptVariables = source["scriptVariables"];
	        this.iterationData = source["iterationData"];
	        this.iteration = source["iteration"];
	        this.iterationCount = source["iterationCount"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GrpcResponse {
	    grpcCode: string;
	    grpcMessage: string;
	    status: string;
	    headers: KeyValue[];
	    trailers: KeyValue[];
	    messages: GrpcMessage[];
	    body: string;
	    duration: number;
	    size: number;
	    timestamp?: number;
	    error?: string;
	    skipped?: boolean;
	    skipReason?: string;
	    method: GrpcMethodInfo;
	    preRequestResult: ScriptResult;
	    testResult: ScriptResult;
	    collectionVariableUpdates?: Record<string, string>;
	    collectionVariablesRemoved?: string[];
	    environmentUpdates?: Record<string, string>;
	    environmentRemoved?: string[];
	    globalVariableUpdates?: Record<string, string>;
	    globalVariablesRemoved?: string[];
	
	    static createFrom(source: any = {}) {
	        return new GrpcResponse(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.grpcCode = source["grpcCode"];
	        this.grpcMessage = source["grpcMessage"];
	        this.status = source["status"];
	        this.headers = this.convertValues(source["headers"], KeyValue);
	        this.trailers = this.convertValues(source["trailers"], KeyValue);
	        this.messages = this.convertValues(source["messages"], GrpcMessage);
	        this.body = source["body"];
	        this.duration = source["duration"];
	        this.size = source["size"];
	        this.timestamp = source["timestamp"];
	        this.error = source["error"];
	        this.skipped = source["skipped"];
	        this.skipReason = source["skipReason"];
	        this.method = this.convertValues(source["method"], GrpcMethodInfo);
	        this.preRequestResult = this.convertValues(source["preRequestResult"], ScriptResult);
	        this.testResult = this.convertValues(source["testResult"], ScriptResult);
	        this.collectionVariableUpdates = source["collectionVariableUpdates"];
	        this.collectionVariablesRemoved = source["collectionVariablesRemoved"];
	        this.environmentUpdates = source["environmentUpdates"];
	        this.environmentRemoved = source["environmentRemoved"];
	        this.globalVariableUpdates = source["globalVariableUpdates"];
	        this.globalVariablesRemoved = source["globalVariablesRemoved"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GrpcServiceDefinition {
	    source: string;
	    services: string[];
	    methods: GrpcMethodInfo[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new GrpcServiceDefinition(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.services = source["services"];
	        this.methods = this.convertValues(source["methods"], GrpcMethodInfo);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GrpcStreamSendResult {
	    ok: boolean;
	    sent: number;
	    error?: string;
	    recorded?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GrpcStreamSendResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.sent = source["sent"];
	        this.error = source["error"];
	        this.recorded = source["recorded"];
	    }
	}
	
	
	export class JWTBearerPreview {
	    token: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new JWTBearerPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.token = source["token"];
	        this.error = source["error"];
	    }
	}
	export class K6ExportFile {
	    path: string;
	    content: string;
	
	    static createFrom(source: any = {}) {
	        return new K6ExportFile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.content = source["content"];
	    }
	}
	export class K6ExportStep {
	    stepId: string;
	    tag: string;
	
	    static createFrom(source: any = {}) {
	        return new K6ExportStep(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.stepId = source["stepId"];
	        this.tag = source["tag"];
	    }
	}
	export class K6ExportWarning {
	    level: string;
	    step?: number;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new K6ExportWarning(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.level = source["level"];
	        this.step = source["step"];
	        this.message = source["message"];
	    }
	}
	export class K6ExportResult {
	    files?: K6ExportFile[];
	    script: string;
	    fileName: string;
	    warnings: K6ExportWarning[];
	    steps: K6ExportStep[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new K6ExportResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.files = this.convertValues(source["files"], K6ExportFile);
	        this.script = source["script"];
	        this.fileName = source["fileName"];
	        this.warnings = this.convertValues(source["warnings"], K6ExportWarning);
	        this.steps = this.convertValues(source["steps"], K6ExportStep);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class K6Info {
	    found: boolean;
	    path: string;
	    version: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new K6Info(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.found = source["found"];
	        this.path = source["path"];
	        this.version = source["version"];
	        this.error = source["error"];
	    }
	}
	
	
	
	
	
	export class LoadCheck {
	    type: string;
	    path?: string;
	    value?: string;
	
	    static createFrom(source: any = {}) {
	        return new LoadCheck(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.path = source["path"];
	        this.value = source["value"];
	    }
	}
	export class LoadDataPreview {
	    path: string;
	    columns: string[];
	    rows: string[][];
	    total: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new LoadDataPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.columns = source["columns"];
	        this.rows = source["rows"];
	        this.total = source["total"];
	        this.error = source["error"];
	    }
	}
	export class LoadDataSource {
	    path: string;
	    mode: string;
	
	    static createFrom(source: any = {}) {
	        return new LoadDataSource(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.mode = source["mode"];
	    }
	}
	export class LoadStage {
	    durationMs: number;
	    target: number;
	
	    static createFrom(source: any = {}) {
	        return new LoadStage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.durationMs = source["durationMs"];
	        this.target = source["target"];
	    }
	}
	export class LoadExecutor {
	    type: string;
	    vus?: number;
	    durationMs?: number;
	    stages?: LoadStage[];
	    rate?: number;
	    timeUnitMs?: number;
	    preAllocatedVUs?: number;
	    maxVUs?: number;
	
	    static createFrom(source: any = {}) {
	        return new LoadExecutor(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.vus = source["vus"];
	        this.durationMs = source["durationMs"];
	        this.stages = this.convertValues(source["stages"], LoadStage);
	        this.rate = source["rate"];
	        this.timeUnitMs = source["timeUnitMs"];
	        this.preAllocatedVUs = source["preAllocatedVUs"];
	        this.maxVUs = source["maxVUs"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LoadExtract {
	    var: string;
	    from: string;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new LoadExtract(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.var = source["var"];
	        this.from = source["from"];
	        this.path = source["path"];
	    }
	}
	export class LoadRunProgress {
	    elapsedMs: number;
	    vus: number;
	    maxVUs: number;
	    iterations: number;
	    interrupted: number;
	
	    static createFrom(source: any = {}) {
	        return new LoadRunProgress(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.elapsedMs = source["elapsedMs"];
	        this.vus = source["vus"];
	        this.maxVUs = source["maxVUs"];
	        this.iterations = source["iterations"];
	        this.interrupted = source["interrupted"];
	    }
	}
	export class LoadRunStep {
	    stepId: string;
	    tag: string;
	    requests: number;
	    med: number;
	    p95: number;
	    p99: number;
	    failedRate: number;
	    checksRate: number;
	    checksPassed: number;
	    checksFailed: number;
	
	    static createFrom(source: any = {}) {
	        return new LoadRunStep(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.stepId = source["stepId"];
	        this.tag = source["tag"];
	        this.requests = source["requests"];
	        this.med = source["med"];
	        this.p95 = source["p95"];
	        this.p99 = source["p99"];
	        this.failedRate = source["failedRate"];
	        this.checksRate = source["checksRate"];
	        this.checksPassed = source["checksPassed"];
	        this.checksFailed = source["checksFailed"];
	    }
	}
	export class LoadRunTotals {
	    requests: number;
	    rps: number;
	    avg: number;
	    med: number;
	    p95: number;
	    p99: number;
	    max: number;
	    failedRate: number;
	    failedCount: number;
	    checksPassed: number;
	    checksFailed: number;
	    iterations: number;
	    interrupted: number;
	    maxVUs: number;
	
	    static createFrom(source: any = {}) {
	        return new LoadRunTotals(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.requests = source["requests"];
	        this.rps = source["rps"];
	        this.avg = source["avg"];
	        this.med = source["med"];
	        this.p95 = source["p95"];
	        this.p99 = source["p99"];
	        this.max = source["max"];
	        this.failedRate = source["failedRate"];
	        this.failedCount = source["failedCount"];
	        this.checksPassed = source["checksPassed"];
	        this.checksFailed = source["checksFailed"];
	        this.iterations = source["iterations"];
	        this.interrupted = source["interrupted"];
	        this.maxVUs = source["maxVUs"];
	    }
	}
	export class LoadRunThreshold {
	    metric: string;
	    stepId?: string;
	    expression: string;
	    ok: boolean;
	    actual: number;
	    hasActual: boolean;
	
	    static createFrom(source: any = {}) {
	        return new LoadRunThreshold(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.metric = source["metric"];
	        this.stepId = source["stepId"];
	        this.expression = source["expression"];
	        this.ok = source["ok"];
	        this.actual = source["actual"];
	        this.hasActual = source["hasActual"];
	    }
	}
	export class LoadRunResult {
	    loadTestId: string;
	    collectionId: string;
	    loadTestName: string;
	    environment: string;
	    k6Version: string;
	    status: string;
	    exitCode: number;
	    startedAt: number;
	    finishedAt: number;
	    error?: string;
	    thresholds: LoadRunThreshold[];
	    totals: LoadRunTotals;
	    steps: LoadRunStep[];
	    hasReport: boolean;
	    hasSummary: boolean;
	
	    static createFrom(source: any = {}) {
	        return new LoadRunResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.loadTestId = source["loadTestId"];
	        this.collectionId = source["collectionId"];
	        this.loadTestName = source["loadTestName"];
	        this.environment = source["environment"];
	        this.k6Version = source["k6Version"];
	        this.status = source["status"];
	        this.exitCode = source["exitCode"];
	        this.startedAt = source["startedAt"];
	        this.finishedAt = source["finishedAt"];
	        this.error = source["error"];
	        this.thresholds = this.convertValues(source["thresholds"], LoadRunThreshold);
	        this.totals = this.convertValues(source["totals"], LoadRunTotals);
	        this.steps = this.convertValues(source["steps"], LoadRunStep);
	        this.hasReport = source["hasReport"];
	        this.hasSummary = source["hasSummary"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LoadRunState {
	    running: boolean;
	    stopping: boolean;
	    loadTestId: string;
	    collectionId: string;
	    startedAt: number;
	    plannedMs: number;
	    dashboardUrl: string;
	    k6Version: string;
	    progress: LoadRunProgress;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new LoadRunState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.running = source["running"];
	        this.stopping = source["stopping"];
	        this.loadTestId = source["loadTestId"];
	        this.collectionId = source["collectionId"];
	        this.startedAt = source["startedAt"];
	        this.plannedMs = source["plannedMs"];
	        this.dashboardUrl = source["dashboardUrl"];
	        this.k6Version = source["k6Version"];
	        this.progress = this.convertValues(source["progress"], LoadRunProgress);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class LoadStep {
	    id: string;
	    requestId: string;
	    name?: string;
	    once?: boolean;
	    extract?: LoadExtract[];
	    checks?: LoadCheck[];
	    thinkTimeMs?: number;
	    thinkJitterMs?: number;
	
	    static createFrom(source: any = {}) {
	        return new LoadStep(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.requestId = source["requestId"];
	        this.name = source["name"];
	        this.once = source["once"];
	        this.extract = this.convertValues(source["extract"], LoadExtract);
	        this.checks = this.convertValues(source["checks"], LoadCheck);
	        this.thinkTimeMs = source["thinkTimeMs"];
	        this.thinkJitterMs = source["thinkJitterMs"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LoadScenario {
	    id: string;
	    name: string;
	    executor: LoadExecutor;
	    steps: LoadStep[];
	
	    static createFrom(source: any = {}) {
	        return new LoadScenario(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.executor = this.convertValues(source["executor"], LoadExecutor);
	        this.steps = this.convertValues(source["steps"], LoadStep);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LoadSettings {
	    environment?: string;
	    insecure?: boolean;
	    timeoutMs?: number;
	
	    static createFrom(source: any = {}) {
	        return new LoadSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.environment = source["environment"];
	        this.insecure = source["insecure"];
	        this.timeoutMs = source["timeoutMs"];
	    }
	}
	
	
	export class LoadThreshold {
	    metric: string;
	    stat: string;
	    op: string;
	    value: number;
	    step?: string;
	    abortOnFail?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new LoadThreshold(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.metric = source["metric"];
	        this.stat = source["stat"];
	        this.op = source["op"];
	        this.value = source["value"];
	        this.step = source["step"];
	        this.abortOnFail = source["abortOnFail"];
	    }
	}
	export class LoadTest {
	    id: string;
	    name: string;
	    filesystemName?: string;
	    scenarios: LoadScenario[];
	    thresholds?: LoadThreshold[];
	    data?: LoadDataSource;
	    settings: LoadSettings;
	
	    static createFrom(source: any = {}) {
	        return new LoadTest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.filesystemName = source["filesystemName"];
	        this.scenarios = this.convertValues(source["scenarios"], LoadScenario);
	        this.thresholds = this.convertValues(source["thresholds"], LoadThreshold);
	        this.data = this.convertValues(source["data"], LoadDataSource);
	        this.settings = this.convertValues(source["settings"], LoadSettings);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LoadTestRequest {
	    id: string;
	    requestType: string;
	
	    static createFrom(source: any = {}) {
	        return new LoadTestRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.requestType = source["requestType"];
	    }
	}
	
	export class McpContent {
	    type: string;
	    text?: string;
	    data?: string;
	    mimeType?: string;
	    uri?: string;
	    name?: string;
	    description?: string;
	
	    static createFrom(source: any = {}) {
	        return new McpContent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.text = source["text"];
	        this.data = source["data"];
	        this.mimeType = source["mimeType"];
	        this.uri = source["uri"];
	        this.name = source["name"];
	        this.description = source["description"];
	    }
	}
	export class McpNotification {
	    method: string;
	    params?: string;
	
	    static createFrom(source: any = {}) {
	        return new McpNotification(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.method = source["method"];
	        this.params = source["params"];
	    }
	}
	export class McpPrompt {
	    name: string;
	    title?: string;
	    description?: string;
	    arguments?: string;
	
	    static createFrom(source: any = {}) {
	        return new McpPrompt(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.arguments = source["arguments"];
	    }
	}
	export class McpResource {
	    uri: string;
	    name?: string;
	    title?: string;
	    description?: string;
	    mimeType?: string;
	
	    static createFrom(source: any = {}) {
	        return new McpResource(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.uri = source["uri"];
	        this.name = source["name"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.mimeType = source["mimeType"];
	    }
	}
	export class McpTool {
	    name: string;
	    title?: string;
	    description?: string;
	    inputSchema?: string;
	    outputSchema?: string;
	    annotations?: string;
	    rejected?: string;
	
	    static createFrom(source: any = {}) {
	        return new McpTool(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.inputSchema = source["inputSchema"];
	        this.outputSchema = source["outputSchema"];
	        this.annotations = source["annotations"];
	        this.rejected = source["rejected"];
	    }
	}
	export class McpResponse {
	    http: HttpResponse;
	    serverName?: string;
	    serverVersion?: string;
	    instructions?: string;
	    protocolVersion?: string;
	    supportedVersions: string[];
	    capabilities: string[];
	    resultType?: string;
	    result?: string;
	    content: McpContent[];
	    structuredContent?: string;
	    isError?: boolean;
	    tools: McpTool[];
	    resources: McpResource[];
	    prompts: McpPrompt[];
	    nextCursor?: string;
	    ttlMs?: number;
	    cacheScope?: string;
	    inputRequests?: string;
	    requestState?: string;
	    notifications: McpNotification[];
	    rpcErrorCode?: number;
	    rpcErrorMessage?: string;
	    rpcErrorData?: string;
	    warnings: string[];
	    error?: string;
	    stderr?: string;
	
	    static createFrom(source: any = {}) {
	        return new McpResponse(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.http = this.convertValues(source["http"], HttpResponse);
	        this.serverName = source["serverName"];
	        this.serverVersion = source["serverVersion"];
	        this.instructions = source["instructions"];
	        this.protocolVersion = source["protocolVersion"];
	        this.supportedVersions = source["supportedVersions"];
	        this.capabilities = source["capabilities"];
	        this.resultType = source["resultType"];
	        this.result = source["result"];
	        this.content = this.convertValues(source["content"], McpContent);
	        this.structuredContent = source["structuredContent"];
	        this.isError = source["isError"];
	        this.tools = this.convertValues(source["tools"], McpTool);
	        this.resources = this.convertValues(source["resources"], McpResource);
	        this.prompts = this.convertValues(source["prompts"], McpPrompt);
	        this.nextCursor = source["nextCursor"];
	        this.ttlMs = source["ttlMs"];
	        this.cacheScope = source["cacheScope"];
	        this.inputRequests = source["inputRequests"];
	        this.requestState = source["requestState"];
	        this.notifications = this.convertValues(source["notifications"], McpNotification);
	        this.rpcErrorCode = source["rpcErrorCode"];
	        this.rpcErrorMessage = source["rpcErrorMessage"];
	        this.rpcErrorData = source["rpcErrorData"];
	        this.warnings = source["warnings"];
	        this.error = source["error"];
	        this.stderr = source["stderr"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class MockRequestLog {
	    id: string;
	    method: string;
	    path: string;
	    query: string;
	    matched: boolean;
	    exampleId?: string;
	    exampleName?: string;
	    requestName?: string;
	    requestId?: string;
	    note?: string;
	    statusCode: number;
	    durationMs: number;
	    timestamp: number;
	
	    static createFrom(source: any = {}) {
	        return new MockRequestLog(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.method = source["method"];
	        this.path = source["path"];
	        this.query = source["query"];
	        this.matched = source["matched"];
	        this.exampleId = source["exampleId"];
	        this.exampleName = source["exampleName"];
	        this.requestName = source["requestName"];
	        this.requestId = source["requestId"];
	        this.note = source["note"];
	        this.statusCode = source["statusCode"];
	        this.durationMs = source["durationMs"];
	        this.timestamp = source["timestamp"];
	    }
	}
	export class MockRoute {
	    exampleId: string;
	    exampleName: string;
	    requestId: string;
	    requestName: string;
	    method: string;
	    pathTemplate: string;
	    query: KeyValue[];
	    statusCode: number;
	    status: string;
	    headers: KeyValue[];
	    body: string;
	    bodyMediaType: string;
	    delayMs: number;
	
	    static createFrom(source: any = {}) {
	        return new MockRoute(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.exampleId = source["exampleId"];
	        this.exampleName = source["exampleName"];
	        this.requestId = source["requestId"];
	        this.requestName = source["requestName"];
	        this.method = source["method"];
	        this.pathTemplate = source["pathTemplate"];
	        this.query = this.convertValues(source["query"], KeyValue);
	        this.statusCode = source["statusCode"];
	        this.status = source["status"];
	        this.headers = this.convertValues(source["headers"], KeyValue);
	        this.body = source["body"];
	        this.bodyMediaType = source["bodyMediaType"];
	        this.delayMs = source["delayMs"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MockRequestRef {
	    requestId: string;
	    requestName: string;
	    method: string;
	    loaded: boolean;
	    routes: MockRoute[];
	
	    static createFrom(source: any = {}) {
	        return new MockRequestRef(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.requestId = source["requestId"];
	        this.requestName = source["requestName"];
	        this.method = source["method"];
	        this.loaded = source["loaded"];
	        this.routes = this.convertValues(source["routes"], MockRoute);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class MockServerConfig {
	    port: number;
	    collectionId: string;
	    collectionName: string;
	    routes: MockRoute[];
	    requests: MockRequestRef[];
	    simulateLatency: boolean;
	
	    static createFrom(source: any = {}) {
	        return new MockServerConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.port = source["port"];
	        this.collectionId = source["collectionId"];
	        this.collectionName = source["collectionName"];
	        this.routes = this.convertValues(source["routes"], MockRoute);
	        this.requests = this.convertValues(source["requests"], MockRequestRef);
	        this.simulateLatency = source["simulateLatency"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MockServerStatus {
	    running: boolean;
	    port: number;
	    url: string;
	    collectionId: string;
	    collectionName: string;
	    routeCount: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new MockServerStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.running = source["running"];
	        this.port = source["port"];
	        this.url = source["url"];
	        this.collectionId = source["collectionId"];
	        this.collectionName = source["collectionName"];
	        this.routeCount = source["routeCount"];
	        this.error = source["error"];
	    }
	}
	
	export class MqttPublishMessage {
	    topic: string;
	    payload: string;
	    format?: string;
	    qos: number;
	    retain: boolean;
	    properties?: MqttPublishProperties;
	
	    static createFrom(source: any = {}) {
	        return new MqttPublishMessage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.topic = source["topic"];
	        this.payload = source["payload"];
	        this.format = source["format"];
	        this.qos = source["qos"];
	        this.retain = source["retain"];
	        this.properties = this.convertValues(source["properties"], MqttPublishProperties);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class MqttResult {
	    ok: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new MqttResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.error = source["error"];
	    }
	}
	
	
	export class NatsContext {
	    name: string;
	    description?: string;
	    selected?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new NatsContext(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	        this.selected = source["selected"];
	    }
	}
	export class NatsContextSettings {
	    url: string;
	    authType: string;
	    username?: string;
	    password?: string;
	    token?: string;
	    seed?: string;
	    credentials?: string;
	    certPath?: string;
	    keyPath?: string;
	    inboxPrefix?: string;
	    handshakeFirst?: boolean;
	    notes: string[];
	
	    static createFrom(source: any = {}) {
	        return new NatsContextSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.authType = source["authType"];
	        this.username = source["username"];
	        this.password = source["password"];
	        this.token = source["token"];
	        this.seed = source["seed"];
	        this.credentials = source["credentials"];
	        this.certPath = source["certPath"];
	        this.keyPath = source["keyPath"];
	        this.inboxPrefix = source["inboxPrefix"];
	        this.handshakeFirst = source["handshakeFirst"];
	        this.notes = source["notes"];
	    }
	}
	export class NatsStream {
	    name: string;
	    subjects: string[];
	    messages: number;
	
	    static createFrom(source: any = {}) {
	        return new NatsStream(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.subjects = source["subjects"];
	        this.messages = source["messages"];
	    }
	}
	export class NatsEndpoint {
	    subject: string;
	    service: string;
	    name: string;
	    description?: string;
	
	    static createFrom(source: any = {}) {
	        return new NatsEndpoint(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.subject = source["subject"];
	        this.service = source["service"];
	        this.name = source["name"];
	        this.description = source["description"];
	    }
	}
	export class NatsDiscovery {
	    server: string;
	    version: string;
	    endpoints: NatsEndpoint[];
	    streams: NatsStream[];
	
	    static createFrom(source: any = {}) {
	        return new NatsDiscovery(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.server = source["server"];
	        this.version = source["version"];
	        this.endpoints = this.convertValues(source["endpoints"], NatsEndpoint);
	        this.streams = this.convertValues(source["streams"], NatsStream);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class NetworkSettings {
	    proxyMode: string;
	    proxyUrl: string;
	    proxyBypass: string;
	    caCertificates: string[];
	    skipTLSVerification?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new NetworkSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.proxyMode = source["proxyMode"];
	        this.proxyUrl = source["proxyUrl"];
	        this.proxyBypass = source["proxyBypass"];
	        this.caCertificates = source["caCertificates"];
	        this.skipTLSVerification = source["skipTLSVerification"];
	    }
	}
	export class OAuth2TokenResponse {
	    access_token: string;
	    token_type: string;
	    expires_in: number;
	    refresh_token?: string;
	    scope?: string;
	    id_token?: string;
	    error?: string;
	    error_description?: string;
	
	    static createFrom(source: any = {}) {
	        return new OAuth2TokenResponse(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.access_token = source["access_token"];
	        this.token_type = source["token_type"];
	        this.expires_in = source["expires_in"];
	        this.refresh_token = source["refresh_token"];
	        this.scope = source["scope"];
	        this.id_token = source["id_token"];
	        this.error = source["error"];
	        this.error_description = source["error_description"];
	    }
	}
	export class PerformanceProcess {
	    pid: number;
	    parentPid: number;
	    name: string;
	    kind: string;
	    role: string;
	    cpuPercent?: number;
	    memoryBytes?: number;
	    uptimeSeconds?: number;
	
	    static createFrom(source: any = {}) {
	        return new PerformanceProcess(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.pid = source["pid"];
	        this.parentPid = source["parentPid"];
	        this.name = source["name"];
	        this.kind = source["kind"];
	        this.role = source["role"];
	        this.cpuPercent = source["cpuPercent"];
	        this.memoryBytes = source["memoryBytes"];
	        this.uptimeSeconds = source["uptimeSeconds"];
	    }
	}
	export class PerformanceSample {
	    sampledAt: number;
	    intervalMs: number;
	    mainPid: number;
	    mainUptimeSeconds: number;
	    totalCpuPercent?: number;
	    totalMemoryBytes?: number;
	    processes: PerformanceProcess[];
	    sensorLimited: boolean;
	
	    static createFrom(source: any = {}) {
	        return new PerformanceSample(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sampledAt = source["sampledAt"];
	        this.intervalMs = source["intervalMs"];
	        this.mainPid = source["mainPid"];
	        this.mainUptimeSeconds = source["mainUptimeSeconds"];
	        this.totalCpuPercent = source["totalCpuPercent"];
	        this.totalMemoryBytes = source["totalMemoryBytes"];
	        this.processes = this.convertValues(source["processes"], PerformanceProcess);
	        this.sensorLimited = source["sensorLimited"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	
	export class SocketIOEmitMessage {
	    eventName: string;
	    args: string[];
	    namespace: string;
	    ack: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SocketIOEmitMessage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.eventName = source["eventName"];
	        this.args = source["args"];
	        this.namespace = source["namespace"];
	        this.ack = source["ack"];
	    }
	}
	export class SocketIOEmitResult {
	    ok: boolean;
	    ackId?: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new SocketIOEmitResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.ackId = source["ackId"];
	        this.error = source["error"];
	    }
	}
	
	
	
	export class UpdateInfo {
	    version: string;
	    releaseNotes: string;
	    publishedAt: string;
	    downloadUrl: string;
	    assetName: string;
	    sha256: string;
	    signatureUrl: string;
	    manualInstallUrl: string;
	
	    static createFrom(source: any = {}) {
	        return new UpdateInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.releaseNotes = source["releaseNotes"];
	        this.publishedAt = source["publishedAt"];
	        this.downloadUrl = source["downloadUrl"];
	        this.assetName = source["assetName"];
	        this.sha256 = source["sha256"];
	        this.signatureUrl = source["signatureUrl"];
	        this.manualInstallUrl = source["manualInstallUrl"];
	    }
	}
	export class UpdateCheckResult {
	    info?: UpdateInfo;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new UpdateCheckResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.info = this.convertValues(source["info"], UpdateInfo);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class WebSocketSendMessage {
	    type: string;
	    data: string;
	    encoding?: string;
	    code?: number;
	
	    static createFrom(source: any = {}) {
	        return new WebSocketSendMessage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.data = source["data"];
	        this.encoding = source["encoding"];
	        this.code = source["code"];
	    }
	}
	export class WebSocketSendResult {
	    ok: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new WebSocketSendResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.error = source["error"];
	    }
	}

}

export namespace proxycapture {
	
	export class AuthorityInfo {
	    exists: boolean;
	    trusted: boolean;
	    path: string;
	    subject: string;
	    fingerprint: string;
	    notAfter: string;
	
	    static createFrom(source: any = {}) {
	        return new AuthorityInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.exists = source["exists"];
	        this.trusted = source["trusted"];
	        this.path = source["path"];
	        this.subject = source["subject"];
	        this.fingerprint = source["fingerprint"];
	        this.notAfter = source["notAfter"];
	    }
	}
	export class Config {
	    port: number;
	    include: string;
	    service: string;
	    certificate: string;
	    key: string;
	    listenIP: string;
	    clientIP: string;
	    identifyProcess: boolean;
	    sslHosts: string[];
	    systemProxy: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Config(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.port = source["port"];
	        this.include = source["include"];
	        this.service = source["service"];
	        this.certificate = source["certificate"];
	        this.key = source["key"];
	        this.listenIP = source["listenIP"];
	        this.clientIP = source["clientIP"];
	        this.identifyProcess = source["identifyProcess"];
	        this.sslHosts = source["sslHosts"];
	        this.systemProxy = source["systemProxy"];
	    }
	}
	export class Entry {
	    stream?: string;
	    inProgress?: boolean;
	    process?: string;
	    local?: boolean;
	    rule?: string;
	    rewritten?: string;
	    protocol?: string;
	    id: number;
	    started: string;
	    method: string;
	    host: string;
	    url: string;
	    path: string;
	    status: number;
	    duration: number;
	    received: number;
	    sent: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new Entry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.stream = source["stream"];
	        this.inProgress = source["inProgress"];
	        this.process = source["process"];
	        this.local = source["local"];
	        this.rule = source["rule"];
	        this.rewritten = source["rewritten"];
	        this.protocol = source["protocol"];
	        this.id = source["id"];
	        this.started = source["started"];
	        this.method = source["method"];
	        this.host = source["host"];
	        this.url = source["url"];
	        this.path = source["path"];
	        this.status = source["status"];
	        this.duration = source["duration"];
	        this.received = source["received"];
	        this.sent = source["sent"];
	        this.error = source["error"];
	    }
	}
	export class Message {
	    archived?: boolean;
	    headers: Record<string, Array<string>>;
	    body: string;
	    truncated: boolean;
	    binary: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Message(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.archived = source["archived"];
	        this.headers = source["headers"];
	        this.body = source["body"];
	        this.truncated = source["truncated"];
	        this.binary = source["binary"];
	    }
	}
	export class Frame {
	    direction: string;
	    kind: string;
	    text: string;
	    size: number;
	
	    static createFrom(source: any = {}) {
	        return new Frame(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.direction = source["direction"];
	        this.kind = source["kind"];
	        this.text = source["text"];
	        this.size = source["size"];
	    }
	}
	export class Exchange {
	    timings?: model.ResponseTime;
	    frames?: Frame[];
	    entry: Entry;
	    request: Message;
	    response: Message;
	
	    static createFrom(source: any = {}) {
	        return new Exchange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.timings = this.convertValues(source["timings"], model.ResponseTime);
	        this.frames = this.convertValues(source["frames"], Frame);
	        this.entry = this.convertValues(source["entry"], Entry);
	        this.request = this.convertValues(source["request"], Message);
	        this.response = this.convertValues(source["response"], Message);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class HeaderValue {
	    name: string;
	    value: string;
	
	    static createFrom(source: any = {}) {
	        return new HeaderValue(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.value = source["value"];
	    }
	}
	export class LocalAnswer {
	    status: number;
	    contentType: string;
	    body: string;
	    delayMs: number;
	    rateKiB: number;
	    errorPercent: number;
	    pause: boolean;
	    script: string;
	
	    static createFrom(source: any = {}) {
	        return new LocalAnswer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.status = source["status"];
	        this.contentType = source["contentType"];
	        this.body = source["body"];
	        this.delayMs = source["delayMs"];
	        this.rateKiB = source["rateKiB"];
	        this.errorPercent = source["errorPercent"];
	        this.pause = source["pause"];
	        this.script = source["script"];
	    }
	}
	
	export class Paused {
	    id: number;
	    method: string;
	    url: string;
	    status: number;
	    body: string;
	
	    static createFrom(source: any = {}) {
	        return new Paused(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.method = source["method"];
	        this.url = source["url"];
	        this.status = source["status"];
	        this.body = source["body"];
	    }
	}
	export class RewriteAction {
	    target: string;
	    pathFrom: string;
	    pathTo: string;
	    setRequestHeaders: HeaderValue[];
	    removeRequestHeaders: string[];
	    setResponseHeaders: HeaderValue[];
	    removeResponseHeaders: string[];
	
	    static createFrom(source: any = {}) {
	        return new RewriteAction(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.target = source["target"];
	        this.pathFrom = source["pathFrom"];
	        this.pathTo = source["pathTo"];
	        this.setRequestHeaders = this.convertValues(source["setRequestHeaders"], HeaderValue);
	        this.removeRequestHeaders = source["removeRequestHeaders"];
	        this.setResponseHeaders = this.convertValues(source["setResponseHeaders"], HeaderValue);
	        this.removeResponseHeaders = source["removeResponseHeaders"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Rule {
	    id: string;
	    name: string;
	    enabled: boolean;
	    kind: string;
	    method: string;
	    url: string;
	    local: LocalAnswer;
	    rewrite: RewriteAction;
	    hits: number;
	
	    static createFrom(source: any = {}) {
	        return new Rule(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.enabled = source["enabled"];
	        this.kind = source["kind"];
	        this.method = source["method"];
	        this.url = source["url"];
	        this.local = this.convertValues(source["local"], LocalAnswer);
	        this.rewrite = this.convertValues(source["rewrite"], RewriteAction);
	        this.hits = source["hits"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SearchHit {
	    id: number;
	    where: string[];
	
	    static createFrom(source: any = {}) {
	        return new SearchHit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.where = source["where"];
	    }
	}
	export class Status {
	    config: Config;
	    rules: number;
	    address: string;
	    running: boolean;
	    count: number;
	    systemProxy: boolean;
	    source?: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.config = this.convertValues(source["config"], Config);
	        this.rules = source["rules"];
	        this.address = source["address"];
	        this.running = source["running"];
	        this.count = source["count"];
	        this.systemProxy = source["systemProxy"];
	        this.source = source["source"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace secrets {
	
	export class Entry {
	    name: string;
	    path?: string;
	    field?: string;
	    browse?: string;
	    detail?: string;
	
	    static createFrom(source: any = {}) {
	        return new Entry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.field = source["field"];
	        this.browse = source["browse"];
	        this.detail = source["detail"];
	    }
	}

}

