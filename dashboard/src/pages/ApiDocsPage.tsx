import React, { useState, useMemo, useEffect } from "react";
import { useParams, useNavigate, Link, useLocation } from "react-router-dom";
import { apiDocs, ApiEndpoint } from "@/data/api-docs";
import {
  ChevronRight,
  ChevronDown,
  Copy,
  Search,
  Menu,
  X,
  Lock,
  ExternalLink,
  BookOpen,
  ArrowRight,
  ArrowLeft,
  Terminal,
  Zap,
  Cpu,
} from "lucide-react";
import { toast } from "sonner";

// Professional Syntax Highlighting Simulation
const highlightCode = (
  code: string,
  language: "json" | "bash" | "javascript" | "python",
) => {
  if (!code) return null;

  if (language === "json") {
    return code.split("\n").map((line, i) => {
      const keyMatch = line.match(/"(\w+)":/);
      if (keyMatch) {
        const key = keyMatch[1];
        const parts = line.split(`"${key}":`);
        return (
          <div key={i} className="whitespace-pre">
            {parts[0]}
            <span className="text-pink-400">"{key}"</span>:
            <span className="text-blue-300">{parts[1]}</span>
          </div>
        );
      }
      return (
        <div key={i} className="whitespace-pre text-slate-300">
          {line}
        </div>
      );
    });
  }

  // Basic highlight for other languages
  return <div className="whitespace-pre text-slate-300">{code}</div>;
};

const DEFAULT_BASE_URL = "https://track-api.dev-server.one/api";

const tryParseJson = (value?: string) => {
  if (!value) return undefined;

  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
};

const toPythonLiteral = (value: unknown, indent = 0): string => {
  const spacing = " ".repeat(indent);
  const nextSpacing = " ".repeat(indent + 4);

  if (value === null) return "None";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "bigint")
    return String(value);
  if (typeof value === "boolean") return value ? "True" : "False";
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    return `[
${value.map((item) => `${nextSpacing}${toPythonLiteral(item, indent + 4)}`).join(",\n")}
${spacing}]`;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return "{}";
    return `{
${entries
  .map(
    ([key, item]) =>
      `${nextSpacing}${JSON.stringify(key)}: ${toPythonLiteral(item, indent + 4)}`,
  )
  .join(",\n")}
${spacing}}`;
  }

  return JSON.stringify(String(value));
};

const getParameterExample = (name: string) => {
  return `YOUR_${name.replace(/[^a-zA-Z0-9]+/g, "_").toUpperCase()}`;
};

const buildPath = (endpoint: ApiEndpoint) => {
  const parameterMap = new Map(
    (endpoint.parameters ?? []).map((parameter) => [
      parameter.name,
      parameter.example,
    ]),
  );

  const path = endpoint.path.replace(
    /:([A-Za-z0-9_]+)/g,
    (_, rawName: string) => {
      const sampleValue =
        endpoint.samplePathParams?.[rawName] ?? parameterMap.get(rawName);
      return encodeURIComponent(
        String(sampleValue ?? getParameterExample(rawName)),
      );
    },
  );

  const queryEntries = endpoint.sampleQuery
    ? Object.entries(endpoint.sampleQuery)
    : (endpoint.parameters ?? [])
        .filter((parameter) => parameter.in === "query" && parameter.required)
        .map(
          (parameter) =>
            [
              parameter.name,
              parameter.example ?? getParameterExample(parameter.name),
            ] as const,
        );

  if (queryEntries.length === 0) {
    return path;
  }

  const query = new URLSearchParams(
    queryEntries.map(([key, value]) => [key, String(value)]),
  ).toString();

  return `${path}?${query}`;
};

const buildHeaders = (endpoint: ApiEndpoint) => {
  const headers: Record<string, string> = {
    "X-API-Key": endpoint.sampleHeaders?.["X-API-Key"] ?? "azora_<your-key>",
  };

  (endpoint.parameters ?? [])
    .filter(
      (parameter) =>
        parameter.in === "header" && parameter.name !== "X-API-Key",
    )
    .forEach((parameter) => {
      headers[parameter.name] =
        endpoint.sampleHeaders?.[parameter.name] ??
        parameter.example ??
        getParameterExample(parameter.name);
    });

  if (endpoint.requestBody && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  return headers;
};

// Code Generators
const generateCurl = (endpoint: ApiEndpoint) => {
  if (endpoint.id === "auth-header") {
    return Object.entries(buildHeaders(endpoint))
      .map(([key, value]) => `${key}: ${value}`)
      .join("\n");
  }

  const url = `${DEFAULT_BASE_URL}${buildPath(endpoint)}`;
  const headers = buildHeaders(endpoint);
  const lines = [`curl -X ${endpoint.method} "${url}"`];

  Object.entries(headers).forEach(([key, value]) => {
    lines.push(`  -H "${key}: ${value}"`);
  });

  if (endpoint.requestBody) {
    lines.push(`  -d '${endpoint.requestBody}'`);
  }

  return lines.join(" \\\n");
};

const generateJavascript = (endpoint: ApiEndpoint) => {
  if (endpoint.id === "auth-header") {
    return `const headers = ${JSON.stringify(buildHeaders(endpoint), null, 2)};`;
  }

  const url = `${DEFAULT_BASE_URL}${buildPath(endpoint)}`;
  const headers = JSON.stringify(buildHeaders(endpoint), null, 2)
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");

  let js = `const response = await fetch("${url}", {\n`;
  js += `  method: "${endpoint.method}",\n`;
  js += `  headers: ${headers}`;
  if (endpoint.requestBody) {
    js += `,\n  body: JSON.stringify(${endpoint.requestBody})`;
  }
  js += `\n});\n\nconst data = await response.json();`;
  return js;
};

const generatePython = (endpoint: ApiEndpoint) => {
  const headers = toPythonLiteral(buildHeaders(endpoint));

  if (endpoint.id === "auth-header") {
    return `headers = ${headers}`;
  }

  let py = `import requests\n\n`;
  py += `url = "${DEFAULT_BASE_URL}${buildPath(endpoint)}"\n`;
  py += `headers = ${headers}\n\n`;

  const method = endpoint.method.toLowerCase();
  const bodyObject = tryParseJson(endpoint.requestBody);
  if (bodyObject !== undefined) {
    py += `data = ${toPythonLiteral(bodyObject)}\n`;
    py += `response = requests.${method}(url, headers=headers, json=data)`;
  } else {
    py += `response = requests.${method}(url, headers=headers)`;
  }

  py += `\nprint(response.json())`;
  return py;
};

export default function ApiDocsPage() {
  const { endpointId } = useParams<{ endpointId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const allEndpoints = useMemo(() => {
    const flat: (ApiEndpoint & { category: string })[] = [];
    Object.entries(apiDocs).forEach(([category, endpoints]) => {
      endpoints.forEach((e) => flat.push({ ...e, category }));
    });
    return flat;
  }, []);

  const currentEndpoint = useMemo(() => {
    return allEndpoints.find((e) => e.id === endpointId);
  }, [endpointId, allEndpoints]);

  const navIndices = useMemo(() => {
    const currentIndex = allEndpoints.findIndex((e) => e.id === endpointId);
    return {
      prev: currentIndex > 0 ? allEndpoints[currentIndex - 1] : null,
      next:
        currentIndex < allEndpoints.length - 1
          ? allEndpoints[currentIndex + 1]
          : null,
    };
  }, [endpointId, allEndpoints]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  };

  useEffect(() => {
    setIsSidebarOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-[#fcfcfd] dark:bg-[#09090b] text-[#18181b] dark:text-[#f4f4f5] font-sans selection:bg-blue-500/30">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 h-14 bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-md border-b border-[#e4e4e7] dark:border-[#27272a] z-50 px-4 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="lg:hidden p-1.5 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-md transition-colors"
          >
            {isSidebarOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
          <Link to="/docs" className="flex items-center gap-2.5 group">
            <div className="w-7 h-7 bg-blue-600 rounded-md flex items-center justify-center text-white shadow-lg shadow-blue-600/20 group-hover:scale-105 transition-transform">
              <Zap size={16} fill="white" />
            </div>
            <span className="font-bold text-[15px] tracking-tight">
              Tracker API
            </span>
          </Link>
          <div className="hidden lg:flex items-center gap-1.5 ml-2 px-2 py-0.5 bg-gray-100 dark:bg-zinc-800 rounded text-[10px] font-bold text-gray-500 uppercase tracking-tight">
            <span>Production</span>
            <div className="w-1 h-1 bg-green-500 rounded-full animate-pulse" />
          </div>
        </div>
        <div className="flex-1 max-w-lg px-8 hidden md:block">
          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
            <input
              type="text"
              placeholder="Search API reference..."
              className="w-full bg-gray-100/50 dark:bg-zinc-900/50 border border-transparent focus:border-blue-500/50 focus:bg-white dark:focus:bg-zinc-900 rounded-lg py-1.5 pl-9 pr-4 text-sm outline-none transition-all"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
        <div className="flex items-center gap-4">
          <Link
            to="/dashboard"
            className="text-xs font-semibold text-gray-500 hover:text-blue-600 transition-colors flex items-center gap-1.5"
          >
            Console <ExternalLink size={12} />
          </Link>
          <div className="h-4 w-[1px] bg-gray-200 dark:bg-zinc-800" />
          <button className="text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg transition-colors shadow-sm">
            Sign Up
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-[#09090b] border-r border-[#e4e4e7] dark:border-[#27272a] pt-14 transform transition-transform duration-300 ease-in-out lg:translate-x-0 lg:static lg:h-screen lg:overflow-y-auto custom-scrollbar ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <nav className="p-4 space-y-6">
          <div>
            <h3 className="px-3 mb-2 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              Introduction
            </h3>
            <ul className="space-y-0.5">
              <li>
                <SidebarLink
                  to="/docs"
                  active={!endpointId}
                  label="Getting Started"
                  icon={<BookOpen size={14} />}
                />
              </li>
            </ul>
          </div>
          {Object.entries(apiDocs).map(([category, endpoints]) => {
            const filteredEndpoints = endpoints.filter((e) =>
              e.name.toLowerCase().includes(searchQuery.toLowerCase()),
            );
            if (filteredEndpoints.length === 0) return null;
            return (
              <div key={category}>
                <div className="px-3 mb-2 flex items-center justify-between">
                  <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                    {category}
                  </h3>
                  <ChevronDown size={10} className="text-gray-300" />
                </div>
                <ul className="space-y-0.5">
                  {filteredEndpoints.map((endpoint) => (
                    <li key={endpoint.id}>
                      <SidebarLink
                        to={`/docs/${endpoint.id}`}
                        active={endpointId === endpoint.id}
                        label={endpoint.name}
                        method={endpoint.method}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 pt-14 h-screen overflow-y-auto custom-scrollbar">
        {!endpointId ? (
          <IntroductionView />
        ) : currentEndpoint ? (
          <EndpointView
            endpoint={currentEndpoint}
            copyToClipboard={copyToClipboard}
            navIndices={navIndices}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-gray-400">
            <h2 className="text-lg font-bold">404 - Not Found</h2>
            <Link
              to="/docs"
              className="text-blue-600 mt-2 hover:underline text-sm font-medium"
            >
              Back to safety
            </Link>
          </div>
        )}
      </main>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #e4e4e7; border-radius: 10px; }
        .dark .custom-scrollbar::-webkit-scrollbar-thumb { background: #27272a; }
      `}</style>
    </div>
  );
}

function SidebarLink({
  to,
  active,
  label,
  icon,
  method,
}: {
  to: string;
  active: boolean;
  label: string;
  icon?: React.ReactNode;
  method?: string;
}) {
  return (
    <Link
      to={to}
      className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium transition-all ${active ? "bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400" : "text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-900 hover:text-gray-900 dark:hover:text-zinc-200"}`}
    >
      {icon && (
        <span className={active ? "text-blue-600" : "text-gray-400"}>
          {icon}
        </span>
      )}
      <span className="truncate flex-1">{label}</span>
      {method && (
        <span
          className={`text-[8px] font-bold px-1 py-0.5 rounded ${method === "GET" ? "bg-green-500/10 text-green-600" : method === "POST" ? "bg-blue-500/10 text-blue-600" : method === "DELETE" ? "bg-red-500/10 text-red-600" : "bg-orange-500/10 text-orange-600"}`}
        >
          {method}
        </span>
      )}
    </Link>
  );
}

function IntroductionView() {
  return (
    <div className="max-w-4xl mx-auto px-8 lg:px-16 py-16 animate-in fade-in duration-700">
      <div className="mb-16">
        <h1 className="text-4xl font-extrabold tracking-tight text-[#09090b] dark:text-white mb-4">
          API Reference
        </h1>
        <p className="text-lg text-gray-500 dark:text-zinc-400 max-w-2xl leading-relaxed">
          The Tracker API is organized around REST. Our API has predictable
          resource-oriented URLs, accepts JSON-encoded request bodies, and
          returns JSON-encoded responses.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-16">
        <div className="p-6 bg-white dark:bg-[#09090b] border border-[#e4e4e7] dark:border-[#27272a] rounded-xl shadow-sm hover:border-blue-500/50 transition-colors">
          <div className="w-8 h-8 bg-blue-100 dark:bg-blue-900/30 rounded-lg flex items-center justify-center text-blue-600 mb-4">
            <Lock size={16} />
          </div>
          <h3 className="font-bold text-base mb-2">Authentication</h3>
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Authenticate your requests using API keys. All API requests must be
            made over HTTPS.
          </p>
        </div>
        <div className="p-6 bg-white dark:bg-[#09090b] border border-[#e4e4e7] dark:border-[#27272a] rounded-xl shadow-sm hover:border-blue-500/50 transition-colors">
          <div className="w-8 h-8 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg flex items-center justify-center text-indigo-600 mb-4">
            <Terminal size={16} />
          </div>
          <h3 className="font-bold text-base mb-2">REST API</h3>
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Use any standard HTTP client to interact with our resources through
            JSON payloads.
          </p>
        </div>
      </div>
    </div>
  );
}

function EndpointView({
  endpoint,
  copyToClipboard,
  navIndices,
}: {
  endpoint: ApiEndpoint;
  copyToClipboard: (text: string) => void;
  navIndices: { prev: ApiEndpoint | null; next: ApiEndpoint | null };
}) {
  const [activeTab, setActiveTab] = useState<"curl" | "js" | "python">("curl");
  const successStatus = endpoint.successStatus ?? "200 OK";
  const successLabel = successStatus.split(" ")[1] ?? "Success";

  const generatedCode = useMemo(() => {
    switch (activeTab) {
      case "curl":
        return generateCurl(endpoint);
      case "js":
        return generateJavascript(endpoint);
      case "python":
        return generatePython(endpoint);
      default:
        return "";
    }
  }, [activeTab, endpoint]);

  return (
    <div className="flex flex-col lg:flex-row h-full">
      {/* Documentation Content */}
      <div className="flex-1 px-8 lg:px-16 py-16 overflow-y-auto custom-scrollbar">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 mb-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">
            <span>Reference</span>
            <ChevronRight size={10} />
            <span className="text-gray-600 dark:text-gray-300">v1.0</span>
            <ChevronRight size={10} />
            <span className="text-blue-600">{endpoint.id}</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight mb-4">
            {endpoint.name}
          </h1>
          <p className="text-lg text-gray-500 dark:text-zinc-400 leading-relaxed mb-10">
            {endpoint.description}
          </p>
          <div className="space-y-12">
            <section>
              <h3 className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-6 pb-2 border-b border-[#e4e4e7] dark:border-[#27272a]">
                Authentication
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-gray-50 dark:bg-zinc-900 border border-[#e4e4e7] dark:border-[#27272a] rounded-xl">
                  <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">
                    Required Scope
                  </div>
                  <code className="text-xs text-blue-600 font-bold">
                    {endpoint.scope}
                  </code>
                </div>
                <div className="p-4 bg-gray-50 dark:bg-zinc-900 border border-[#e4e4e7] dark:border-[#27272a] rounded-xl">
                  <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">
                    Auth Scheme
                  </div>
                  <div className="text-xs font-bold">API Key (Header)</div>
                </div>
              </div>
            </section>
            {endpoint.parameters && endpoint.parameters.length > 0 && (
              <section>
                <h3 className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-6 pb-2 border-b border-[#e4e4e7] dark:border-[#27272a]">
                  Parameters
                </h3>
                <div className="divide-y divide-[#e4e4e7] dark:divide-[#27272a]">
                  {endpoint.parameters.map((param) => (
                    <div key={param.name} className="py-5 flex gap-10">
                      <div className="w-32 shrink-0">
                        <code className="text-[13px] font-bold text-blue-600">
                          {param.name}
                        </code>
                        <div className="text-[9px] text-gray-400 font-bold uppercase mt-1 leading-none">
                          {param.in}
                        </div>
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="text-[11px] font-mono text-gray-400">
                            {param.type}
                          </span>
                          {param.required && (
                            <span className="text-[9px] bg-red-500/10 text-red-500 px-1.5 py-0.5 rounded font-bold">
                              REQUIRED
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-gray-600 dark:text-zinc-400 leading-normal">
                          {param.description}
                        </p>
                        {param.example && (
                          <p className="mt-2 text-[12px] text-gray-500 dark:text-zinc-500">
                            Example:{" "}
                            <code className="font-mono text-blue-600">
                              {param.example}
                            </code>
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {endpoint.requestBody && (
              <section>
                <h3 className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-6 pb-2 border-b border-[#e4e4e7] dark:border-[#27272a]">
                  Request Body
                </h3>
                <div className="rounded-xl border border-[#e4e4e7] bg-gray-50 p-4 dark:border-[#27272a] dark:bg-zinc-900">
                  <div className="font-mono text-[13px] text-slate-700 dark:text-slate-300">
                    {highlightCode(endpoint.requestBody, "json")}
                  </div>
                </div>
              </section>
            )}
            <div className="pt-16 mt-16 border-t border-[#e4e4e7] dark:border-[#27272a] flex justify-between gap-4">
              {navIndices.prev ? (
                <Link
                  to={`/docs/${navIndices.prev.id}`}
                  className="flex-1 group"
                >
                  <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 flex items-center gap-1 group-hover:text-blue-600 transition-colors">
                    <ArrowLeft size={10} /> Previous
                  </div>
                  <div className="text-sm font-bold text-gray-900 dark:text-white hover:underline">
                    {navIndices.prev.name}
                  </div>
                </Link>
              ) : (
                <div className="flex-1" />
              )}
              {navIndices.next ? (
                <Link
                  to={`/docs/${navIndices.next.id}`}
                  className="flex-1 text-right group"
                >
                  <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 flex items-center justify-end gap-1 group-hover:text-blue-600 transition-colors">
                    Next <ArrowRight size={10} />
                  </div>
                  <div className="text-sm font-bold text-gray-900 dark:text-white hover:underline">
                    {navIndices.next.name}
                  </div>
                </Link>
              ) : (
                <div className="flex-1" />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Code Console Column */}
      <div className="lg:w-[480px] xl:w-[560px] bg-[#09090b] dark:bg-black lg:border-l border-[#27272a] flex flex-col h-full shadow-2xl relative z-10">
        <div className="flex items-center justify-between px-6 py-3 border-b border-[#27272a]">
          <div className="flex gap-4">
            <button
              onClick={() => setActiveTab("curl")}
              className={`text-[11px] font-bold tracking-tight transition-colors ${activeTab === "curl" ? "text-white border-b-2 border-blue-500 pb-3 -mb-3.5" : "text-zinc-500 hover:text-zinc-300"}`}
            >
              cURL
            </button>
            <button
              onClick={() => setActiveTab("js")}
              className={`text-[11px] font-bold tracking-tight transition-colors ${activeTab === "js" ? "text-white border-b-2 border-blue-500 pb-3 -mb-3.5" : "text-zinc-500 hover:text-zinc-300"}`}
            >
              Javascript
            </button>
            <button
              onClick={() => setActiveTab("python")}
              className={`text-[11px] font-bold tracking-tight transition-colors ${activeTab === "python" ? "text-white border-b-2 border-blue-500 pb-3 -mb-3.5" : "text-zinc-500 hover:text-zinc-300"}`}
            >
              Python
            </button>
          </div>
          <button
            onClick={() => copyToClipboard(generatedCode)}
            className="text-zinc-500 hover:text-white transition-colors"
          >
            <Copy size={14} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar space-y-10">
          <section>
            <div className="flex items-center gap-2 mb-4">
              <div className="w-2 h-2 bg-blue-500 rounded-full" />
              <h4 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Request Example
              </h4>
            </div>
            <div className="bg-zinc-900/50 rounded-lg p-4 font-mono text-[13px] text-zinc-300 border border-zinc-800 shadow-inner overflow-x-auto">
              {highlightCode(
                generatedCode,
                activeTab === "js"
                  ? "javascript"
                  : activeTab === "python"
                    ? "python"
                    : "bash",
              )}
            </div>
          </section>
          <section>
            <div className="flex items-center gap-2 mb-4">
              <div className="w-2 h-2 bg-green-500 rounded-full" />
              <h4 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                Response Sample
              </h4>
            </div>
            <div className="bg-zinc-900/50 rounded-lg p-4 font-mono text-[13px] text-zinc-300 border border-zinc-800 shadow-inner max-h-[500px] overflow-y-auto custom-scrollbar">
              <div className="text-emerald-500 font-bold mb-4 flex items-center gap-2">
                {successStatus}{" "}
                <span className="text-[9px] bg-emerald-500/10 px-1.5 py-0.5 rounded font-bold uppercase tracking-tight">
                  {successLabel}
                </span>
              </div>
              <div className="pl-2">
                {highlightCode(endpoint.responseExample, "json")}
              </div>
            </div>
          </section>
        </div>
        <div className="px-6 py-4 bg-zinc-900/50 border-t border-[#27272a] flex items-center gap-2 text-[10px] font-bold text-zinc-500">
          <Cpu size={12} />
          <span>LAST DEPLOYED: 2 MINUTES AGO</span>
        </div>
      </div>
    </div>
  );
}
