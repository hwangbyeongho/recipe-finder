const form = document.querySelector("#form");
const input = document.querySelector("#food");
const submit = document.querySelector("#submit");
const status = document.querySelector("#status");
const results = document.querySelector("#results");

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const food = input.value.trim();
  if (!food) return;

  loading(true);
  results.hidden = true;
  show(`${food} \uc7ac\ub8cc\uc640 \uc601\uc0c1\uc744 \ucc3e\uace0 \uc788\uc5b4\uc694.`);

  try {
    const response = await fetch("/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ food }),
    });
    const data = await response.json();

    if (!response.ok) throw new Error(data.error);

    render(data);
    status.hidden = true;
  } catch (error) {
    show(error.message || "\uac80\uc0c9\uc5d0 \uc2e4\ud328\ud588\uc2b5\ub2c8\ub2e4.", true);
  } finally {
    loading(false);
  }
});

document.querySelectorAll("[data-food]").forEach((button) => {
  button.addEventListener("click", () => {
    input.value = button.dataset.food;
    form.requestSubmit();
  });
});

function render(data) {
  document.querySelector("#title").textContent = `${data.food} \uc900\ube44\ud558\uae30`;
  document.querySelector("#servings").textContent = data.servings;

  document.querySelector("#ingredients").replaceChildren(...data.ingredients.map((item) => {
    const row = document.createElement("li");
    const name = document.createElement("b");
    const amount = document.createElement("span");

    name.textContent = item.name;
    amount.textContent = item.amount;
    row.append(name, amount);

    return row;
  }));

  document.querySelector("#videos").replaceChildren(...data.videos.map((video) => {
    const link = document.createElement("a");
    const image = document.createElement("img");
    const body = document.createElement("div");
    const title = document.createElement("strong");
    const meta = document.createElement("span");

    link.href = video.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    image.src = video.thumbnail;
    image.alt = "";
    title.textContent = video.title;
    meta.textContent = [
      video.channel,
      formatSubscribers(video.subscriberCount),
    ].filter(Boolean).join(" · ");

    body.append(title, meta);
    link.append(image, body);

    return link;
  }));

  results.hidden = false;
  results.scrollIntoView({ behavior: "smooth" });
}

function loading(value) {
  input.disabled = value;
  submit.disabled = value;
  submit.textContent = value ? "\ucc3e\ub294 \uc911..." : "\ub808\uc2dc\ud53c \ucc3e\uae30";
}

function show(message, error = false) {
  status.textContent = message;
  status.classList.toggle("error", error);
  status.hidden = false;
}

function formatSubscribers(value) {
  if (!Number.isFinite(value) || value <= 0) return "";

  if (value >= 10000) {
    return `\uad6c\ub3c5\uc790 ${roundNumber(value / 10000)}\ub9cc\uba85`;
  }

  if (value >= 1000) {
    return `\uad6c\ub3c5\uc790 ${roundNumber(value / 1000)}\ucc9c\uba85`;
  }

  return `\uad6c\ub3c5\uc790 ${value.toLocaleString("ko-KR")}\uba85`;
}

function roundNumber(value) {
  return value >= 10 ? Math.round(value).toLocaleString("ko-KR") : value.toFixed(1);
}
