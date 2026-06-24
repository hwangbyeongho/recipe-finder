const http = require("http");
const fs = require("fs");
const path = require("path");

loadEnv(path.join(__dirname, ".env.local"));

const port = Number(process.env.PORT) || 3000;
const publicDir = path.join(__dirname, "public");

http.createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/search") {
      const { food = "" } = await readBody(req);
      const query = String(food).trim();

      if (!query || query.length > 50) {
        return json(res, 400, { error: "\uc74c\uc2dd \uc774\ub984\uc744 \uc785\ub825\ud574 \uc8fc\uc138\uc694." });
      }

      if (!process.env.OPENAI_API_KEY || !process.env.YOUTUBE_API_KEY) {
        return json(res, 500, { error: ".env.local \ud30c\uc77c\uc5d0 API \ud0a4\ub97c \uc785\ub825\ud574 \uc8fc\uc138\uc694." });
      }

      const [recipe, videos] = await Promise.all([
        getIngredients(query),
        getVideos(query),
      ]);

      return json(res, 200, { ...recipe, videos });
    }

    if (req.method !== "GET") {
      return json(res, 405, { error: "\uc62c\ubc14\ub974\uc9c0 \uc54a\uc740 \uc694\uccad\uc785\ub2c8\ub2e4." });
    }

    serveFile(req, res);
  } catch (error) {
    console.error(error);
    json(res, 500, { error: friendlyError(error.message) });
  }
}).listen(port, () => {
  console.log(`Recipe Finder: http://localhost:${port}`);
});

async function getIngredients(food) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-5.4-nano",
      instructions: [
        "You are a Korean home-cooking expert.",
        "For the single food entered by the user, return realistic ingredients for 2 servings.",
        "Use Korean ingredient names and practical amounts that can be bought at a grocery store.",
        "Normalize the food name naturally in Korean.",
      ].join(" "),
      input: food,
      text: {
        format: {
          type: "json_schema",
          name: "ingredients",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              food: { type: "string" },
              servings: { type: "string" },
              ingredients: {
                type: "array",
                minItems: 3,
                maxItems: 16,
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    name: { type: "string" },
                    amount: { type: "string" },
                  },
                  required: ["name", "amount"],
                },
              },
            },
            required: ["food", "servings", "ingredients"],
          },
        },
      },
      max_output_tokens: 700,
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || "\uc7ac\ub8cc\ub97c \ubd88\ub7ec\uc624\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4.");
  }

  const text = data.output_text ||
    data.output?.flatMap((item) => item.content || [])
      .find((item) => item.type === "output_text")?.text;

  if (!text) throw new Error("\uc7ac\ub8cc \uc751\ub2f5\uc744 \uc77d\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4.");
  return JSON.parse(text);
}

async function getVideos(food) {
  const params = new URLSearchParams({
    key: process.env.YOUTUBE_API_KEY,
    part: "snippet",
    q: `${food} \ub808\uc2dc\ud53c`,
    type: "video",
    maxResults: "5",
    regionCode: "KR",
    relevanceLanguage: "ko",
    safeSearch: "moderate",
  });

  const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "\uc601\uc0c1\uc744 \ubd88\ub7ec\uc624\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4.");
  }

  const items = data.items || [];
  const channelIds = [...new Set(items.map((item) => item.snippet.channelId).filter(Boolean))];
  const channelMap = await getChannelStats(channelIds);

  return items.map((item) => {
    const channel = channelMap.get(item.snippet.channelId);

    return {
      title: decodeHtml(item.snippet.title),
      channel: decodeHtml(item.snippet.channelTitle),
      subscriberCount: channel?.subscriberCount || null,
      thumbnail: item.snippet.thumbnails?.high?.url || item.snippet.thumbnails?.medium?.url,
      url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
    };
  });
}

async function getChannelStats(channelIds) {
  if (!channelIds.length) return new Map();

  const params = new URLSearchParams({
    key: process.env.YOUTUBE_API_KEY,
    part: "statistics",
    id: channelIds.join(","),
  });

  const response = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "\ucc44\ub110 \uc815\ubcf4\ub97c \ubd88\ub7ec\uc624\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4.");
  }

  return new Map((data.items || []).map((item) => [
    item.id,
    {
      subscriberCount: item.statistics?.hiddenSubscriberCount
        ? null
        : Number(item.statistics?.subscriberCount || 0),
    },
  ]));
}

function serveFile(req, res) {
  const pathname = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  const file = path.resolve(publicDir, `.${decodeURIComponent(pathname)}`);

  if (!file.startsWith(publicDir)) {
    return json(res, 403, { error: "\uc811\uadfc\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4." });
  }

  fs.readFile(file, (error, content) => {
    if (error) {
      return json(res, 404, { error: "\ud398\uc774\uc9c0\ub97c \ucc3e\uc744 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4." });
    }

    const types = {
      ".html": "text/html",
      ".css": "text/css",
      ".js": "text/javascript",
    };

    res.writeHead(200, {
      "Content-Type": `${types[path.extname(file)] || "text/plain"}; charset=utf-8`,
    });
    res.end(content);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => body += chunk);
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function loadEnv(file) {
  if (!fs.existsSync(file)) return;

  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const value = line.trim();
    if (!value || value.startsWith("#")) continue;
    const index = value.indexOf("=");
    if (index > 0) {
      process.env[value.slice(0, index)] ||= value.slice(index + 1).trim();
    }
  }
}

function decodeHtml(value = "") {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function friendlyError(message = "") {
  if (message.includes("quota") || message.includes("billing") || message.includes("insufficient_quota")) {
    return "API \uc0ac\uc6a9 \ud55c\ub3c4\ub098 \uacb0\uc81c \uc124\uc815\uc744 \ud655\uc778\ud574 \uc8fc\uc138\uc694.";
  }
  if (message.includes("API key") || message.includes("key")) {
    return "API \ud0a4 \uc124\uc815\uc744 \ud655\uc778\ud574 \uc8fc\uc138\uc694.";
  }
  return message || "\uac80\uc0c9 \uc911 \ubb38\uc81c\uac00 \ubc1c\uc0dd\ud588\uc2b5\ub2c8\ub2e4.";
}
