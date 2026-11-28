const state = {
  data: null,
  filtered: [],
  answers: new Map(),
  submitted: new Set(),
  mode: "single",
  currentIndex: 0,
  shuffle: false,
  showAnswers: false
};

const elements = {};

document.addEventListener("DOMContentLoaded", () => {
  [
    "subtitle", "chapterSelect", "typeSelect", "searchInput", "chkShuffle",
    "chkInstantCheck", "qNavGrid", "quizContainer", "statDone", "statCorrect",
    "statWrong", "progressBar", "btnReset", "btnGradeAll", "btnDownloadJson",
    "btnToggleShowAllAns", "fileJsonInput"
  ].forEach(id => elements[id] = document.getElementById(id));

  document.querySelectorAll(".mode-tab").forEach(tab => {
    tab.addEventListener("click", () => setMode(tab.dataset.mode));
  });

  elements.chapterSelect.addEventListener("change", applyFilters);
  elements.typeSelect.addEventListener("change", applyFilters);
  elements.searchInput.addEventListener("input", applyFilters);
  elements.chkShuffle.addEventListener("change", applyFilters);
  elements.btnReset.addEventListener("click", resetQuiz);
  elements.btnGradeAll.addEventListener("click", gradeAll);
  elements.btnDownloadJson.addEventListener("click", downloadJson);
  elements.btnToggleShowAllAns.addEventListener("click", toggleShowAnswers);
  elements.fileJsonInput.addEventListener("change", uploadJson);

  loadJson("tthcm_quiz.json");
});

async function loadJson(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Không thể tải file JSON");
    initializeQuiz(await response.json());
  } catch (error) {
    elements.quizContainer.innerHTML = `
      <div class="question-card">
        <h2>Không thể tải dữ liệu câu hỏi</h2>
        <p>${escapeHtml(error.message)}. Hãy chạy qua máy chủ web hoặc dùng nút “Nạp JSON khác”.</p>
      </div>`;
  }
}

function initializeQuiz(data) {
  if (!Array.isArray(data.questions)) throw new Error("JSON không có danh sách questions");
  state.data = data;
  state.answers.clear();
  state.submitted.clear();
  state.showAnswers = false;
  elements.subtitle.textContent = `Ngân hàng ${data.questions.length} câu hỏi trắc nghiệm & điền khuyết có đáp án`;

  elements.chapterSelect.innerHTML = '<option value="all">Tất cả chương</option>' +
    data.chapters.map(ch => `<option value="${ch.chapter}">Chương ${ch.chapter}: ${escapeHtml(ch.title.replace(/^Chương \d+:?\s*/, ""))}</option>`).join("");

  updateTypeOptions();
  applyFilters();
}

function updateTypeOptions() {
  const counts = { multiple_choice: 0, true_false: 0, fill_in_blank: 0 };
  state.data.questions.forEach(q => counts[q.type] = (counts[q.type] || 0) + 1);
  elements.typeSelect.options[0].textContent = `Tất cả loại câu (${state.data.questions.length})`;
  elements.typeSelect.options[1].textContent = `Trắc nghiệm 4 lựa chọn (${counts.multiple_choice || 0})`;
  elements.typeSelect.options[2].textContent = `Đúng / Sai (${counts.true_false || 0})`;
  elements.typeSelect.options[3].textContent = `Điền khuyết (${counts.fill_in_blank || 0})`;
}

function applyFilters() {
  if (!state.data) return;
  const chapter = elements.chapterSelect.value;
  const type = elements.typeSelect.value;
  const keyword = elements.searchInput.value.trim().toLowerCase();
  state.filtered = state.data.questions.filter(q =>
    (chapter === "all" || String(q.chapter) === chapter) &&
    (type === "all" || q.type === type) &&
    (!keyword || q.question.toLowerCase().includes(keyword) ||
      Object.values(q.options || {}).join(" ").toLowerCase().includes(keyword))
  );

  state.shuffle = elements.chkShuffle.checked;
  if (state.shuffle) {
    state.filtered = shuffleArray([...state.filtered]);
  } else {
    state.filtered.sort((a, b) => a.id - b.id);
  }
  state.currentIndex = Math.min(state.currentIndex, Math.max(0, state.filtered.length - 1));
  render();
}

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".mode-tab").forEach(tab =>
    tab.classList.toggle("active", tab.dataset.mode === mode));
  render();
}

function render() {
  updateStats();
  renderNavigation();

  if (!state.filtered.length) {
    elements.quizContainer.innerHTML = '<div class="question-card"><h2>Không tìm thấy câu hỏi</h2><p>Hãy thay đổi chương, loại câu hoặc từ khóa tìm kiếm.</p></div>';
    return;
  }

  if (state.mode === "list") {
    elements.quizContainer.innerHTML = state.filtered.map((q, index) =>
      `<div class="question-card" id="question-${q.id}">${renderQuestion(q, index)}</div>`
    ).join("");
  } else {
    elements.quizContainer.innerHTML = `
      <div class="quiz-topbar">
        <div><span class="badge">Câu ${state.currentIndex + 1}/${state.filtered.length}</span><span class="badge badge-type">${typeLabel(state.filtered[state.currentIndex].type)}</span></div>
        <div class="progress-bar-wrap" style="max-width:220px"><div class="progress-bar-fill" style="width:${((state.currentIndex + 1) / state.filtered.length) * 100}%"></div></div>
      </div>
      <div class="question-card">${renderQuestion(state.filtered[state.currentIndex], state.currentIndex)}</div>
      ${renderFooter()}
    `;
  }
}

function renderQuestion(q, index) {
  const selected = state.answers.get(q.id);
  const submitted = state.submitted.has(q.id);
  const reveal = state.showAnswers || submitted;
  const correct = normalize(selected) === normalize(q.answer) ||
    normalize(selected) === normalize(q.answer_text);
  let content = "";

  if (q.type === "fill_in_blank") {
    content = `
      <div class="fill-blank-box">
        <input class="fill-blank-input" type="text" value="${escapeHtml(selected || "")}"
          data-question-id="${q.id}" placeholder="Nhập đáp án..." ${submitted ? "readonly" : ""} />
        ${submitted ? "" : `<button class="btn btn-primary" data-action="submit-fill" data-id="${q.id}">Kiểm tra</button>`}
      </div>`;
  } else {
    content = `<div class="options-list">${Object.entries(q.options || {}).map(([key, text]) => {
      const isSelected = selected === key;
      const isCorrect = key === q.answer;
      let classes = "option-item";
      if (isSelected) classes += " selected";
      if (reveal && isCorrect) classes += " correct-ans";
      if (reveal && isSelected && !isCorrect) classes += " wrong-ans";
      return `
        <div class="${classes}" data-action="answer" data-id="${q.id}" data-answer="${key}" role="button" tabindex="0">
          <span class="option-key">${key}</span>
          <span>${escapeHtml(text)}</span>
        </div>`;
    }).join("")}</div>`;
  }

  let feedback = "";
  if (reveal) {
    if (q.type === "fill_in_blank") {
      feedback = `
        <div class="feedback-banner ${correct ? "ok" : "err"}">
          <span>${correct ? "✓ Chính xác" : "✕ Chưa chính xác"}</span>
          <strong>Đáp án: ${escapeHtml(q.answer_text)}</strong>
        </div>`;
    } else {
      const selectedText = selected ? q.options[selected] : "";
      feedback = `
        <div class="feedback-banner ${correct ? "ok" : "err"}">
          <span>${correct ? "✓ Chính xác" : "✕ Chưa chính xác"}${selectedText ? ` — bạn chọn: ${escapeHtml(selectedText)}` : ""}</span>
          <strong>Đáp án: ${q.answer}. ${escapeHtml(q.answer_text)}</strong>
        </div>`;
    }
  }

  return `
    <div class="question-title">
      <span class="q-num-prefix">${index + 1}.</span>${escapeHtml(q.question)}
    </div>
    ${content}
    ${feedback}`;
}

function renderFooter() {
  return `
    <div class="nav-footer">
      <button class="btn btn-outline" id="btnPrev" ${state.currentIndex === 0 ? "disabled" : ""}>← Câu trước</button>
      <button class="btn btn-primary" id="btnNext">${state.currentIndex === state.filtered.length - 1 ? "Câu cuối" : "Câu sau →"}</button>
    </div>`;
}

function renderNavigation() {
  elements.qNavGrid.innerHTML = state.filtered.map((q, index) => {
    let classes = "q-dot";
    if (index === state.currentIndex && state.mode === "single") classes += " current";
    if (state.answers.has(q.id)) classes += " answered";
    if (state.submitted.has(q.id)) {
      const selected = state.answers.get(q.id);
      const correct = normalize(selected) === normalize(q.answer) || normalize(selected) === normalize(q.answer_text);
      classes += correct ? " correct" : " wrong";
    }
    return `<button class="${classes}" data-nav-index="${index}" title="Câu ${index + 1}">${index + 1}</button>`;
  }).join("");
}

document.addEventListener("click", event => {
  const nav = event.target.closest("[data-nav-index]");
  if (nav) {
    state.currentIndex = Number(nav.dataset.navIndex);
    if (state.mode === "list") document.getElementById(`question-${state.filtered[state.currentIndex].id}`)?.scrollIntoView({ behavior: "smooth" });
    else render();
    return;
  }

  const answer = event.target.closest('[data-action="answer"]');
  if (answer) {
    selectAnswer(Number(answer.dataset.id), answer.dataset.answer);
    return;
  }

  const fillSubmit = event.target.closest('[data-action="submit-fill"]');
  if (fillSubmit) {
    const id = Number(fillSubmit.dataset.id);
    const input = document.querySelector(`.fill-blank-input[data-question-id="${id}"]`);
    if (input && input.value.trim()) {
      state.answers.set(id, input.value.trim());
      state.submitted.add(id);
      render();
    }
  }

  if (event.target.id === "btnPrev") {
    state.currentIndex = Math.max(0, state.currentIndex - 1);
    render();
  }
  if (event.target.id === "btnNext") {
    state.currentIndex = Math.min(state.filtered.length - 1, state.currentIndex + 1);
    render();
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Enter" && event.target.classList.contains("option-item")) {
    event.target.click();
  }
});

document.addEventListener("change", event => {
  if (!event.target.classList.contains("fill-blank-input")) return;
  const id = Number(event.target.dataset.questionId);
  if (event.target.value.trim()) state.answers.set(id, event.target.value.trim());
  updateStats();
  renderNavigation();
});

function selectAnswer(id, answer) {
  state.answers.set(id, answer);
  if (elements.chkInstantCheck.checked) state.submitted.add(id);
  render();
}

function updateStats() {
  let done = 0, correct = 0, wrong = 0;
  state.filtered.forEach(q => {
    if (state.answers.has(q.id)) done++;
    if (state.submitted.has(q.id)) {
      const selected = state.answers.get(q.id);
      if (normalize(selected) === normalize(q.answer) || normalize(selected) === normalize(q.answer_text)) correct++;
      else wrong++;
    }
  });
  elements.statDone.textContent = `${done}/${state.filtered.length}`;
  elements.statCorrect.textContent = correct;
  elements.statWrong.textContent = wrong;
  elements.progressBar.style.width = `${state.filtered.length ? (done / state.filtered.length) * 100 : 0}%`;
}

function gradeAll() {
  state.filtered.forEach(q => {
    if (state.answers.has(q.id)) state.submitted.add(q.id);
  });
  state.showAnswers = true;
  render();
  elements.btnToggleShowAllAns.textContent = "🙈 Ẩn đáp án";
}

function resetQuiz() {
  state.answers.clear();
  state.submitted.clear();
  state.showAnswers = false;
  state.currentIndex = 0;
  elements.btnToggleShowAllAns.textContent = "👁️ Hiện đáp án";
  render();
}

function toggleShowAnswers() {
  state.showAnswers = !state.showAnswers;
  elements.btnToggleShowAllAns.textContent = state.showAnswers ? "🙈 Ẩn đáp án" : "👁️ Hiện đáp án";
  render();
}

function downloadJson() {
  if (!state.data) return;
  const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "tthcm_quiz.json";
  link.click();
  URL.revokeObjectURL(url);
}

async function uploadJson(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    initializeQuiz(JSON.parse(await file.text()));
  } catch (error) {
    alert("File JSON không hợp lệ: " + error.message);
  }
  event.target.value = "";
}

function normalize(value) {
  return String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[.,;:"“”'’]/g, "").replace(/\s+/g, " ").trim();
}

function shuffleArray(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function typeLabel(type) {
  return { multiple_choice: "Trắc nghiệm", true_false: "Đúng / Sai", fill_in_blank: "Điền khuyết" }[type] || type;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
}
