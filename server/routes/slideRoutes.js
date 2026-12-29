import express from 'express';
import multer from 'multer';
import pdfParse from 'pdf-parse';
import { put, del } from '@vercel/blob';
import { dbQuery } from '../database.js';
import { getTopicText, saveSessionValue, callLLMWithFailover, resolveStageModel } from '../services/aiService.js';
import * as fileUtils from '../utils/fileUtils.js';
import * as ocrPlugin from '../plugins/calculationPlugin.js';
import { parseLlmJson, LATEX_PROMPT_INSTRUCTIONS } from '../utils/latexUtils.js';
import { sanitizeSlideDeckMath } from '../utils/slideMathSanitizer.js';
import { ENGINEERING_STANDARDS } from '../plugins/engineeringStandards.js';
import { getWikipediaKnowledge } from '../services/wikipediaService.js';
import { getKcscVerificationContext } from '../services/kcscService.js';

const router = express.Router();
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});
// In-memory set to track currently active background slide generation tasks
const activeSlideGenerations = new Set();

// Helper: Resolve topic by ID or title with fallback search
async function resolveTopic(topicId) {
  if (!topicId) return null;
  const numId = Number(topicId);
  if (!isNaN(numId) && Number.isInteger(numId) && numId > 0) {
    const topic = await dbQuery.get(
      `SELECT id, title, keywords, pdf_name, extracted_text, category, slide_name, slide_url, slide_deck_json,
              CASE WHEN (slide_data IS NOT NULL OR slide_url IS NOT NULL) THEN 1 ELSE 0 END as has_file
       FROM topics WHERE id = ?`,
      [numId]
    );
    if (topic) return topic;
  }
  const cleanTitle = String(topicId).trim();
  // 1. 완전 일치 우선 검색
  let topic = await dbQuery.get(
    `SELECT id, title, keywords, pdf_name, extracted_text, category, slide_name, slide_url, slide_deck_json,
            CASE WHEN (slide_data IS NOT NULL OR slide_url IS NOT NULL) THEN 1 ELSE 0 END as has_file
     FROM topics WHERE title = ? LIMIT 1`,
    [cleanTitle]
  );
  if (topic) return topic;

  // 2. 검색어가 제목에 포함되거나, 제목이 검색어에 포함되거나, 키워드에 매칭되는 경우
  topic = await dbQuery.get(
    `SELECT id, title, keywords, pdf_name, extracted_text, category, slide_name, slide_url, slide_deck_json,
            CASE WHEN (slide_data IS NOT NULL OR slide_url IS NOT NULL) THEN 1 ELSE 0 END as has_file
     FROM topics 
     WHERE title LIKE ? OR ? LIKE ('%' || title || '%') OR keywords LIKE ?
     ORDER BY LENGTH(title) ASC LIMIT 1`,
    [`%${cleanTitle}%`, cleanTitle, `%${cleanTitle}%`]
  );
  return topic;
}

const MAX_RECENT_LOCKSCREEN_SLIDES = 10;

export function sanitizeMetaSourceMentions(val) {
  if (!val) return val;
  if (typeof val === 'string') {
    let cleaned = val;
    // 1) 괄호로 둘러싸인 "(위키피디아)", "(Wikipedia)", "[위키피디아]" 등 완전 제거
    cleaned = cleaned.replace(/[\(\[\{]\s*(?:위키피디아|위키디피아|Wikipedia|위키)\s*[\)\]\}]/gi, '');
    // 2) "위키피디아 [영문/한글 표제어/사전] 정의와 같이, " / "위키피디아 ... 에 따르면, " 등의 절 전체 정제
    cleaned = cleaned.replace(/(?:위키피디아|위키디피아|Wikipedia|위키)\s*(?:[A-Za-z가-힣\s]+)?\s*(?:정의와\s*같이|에\s*따르면|의\s*개념과\s*같이|사전에\s*따르면|의\s*정의처럼|의\s*정의대로|기준과\s*같이|기준으로|기반으로)?\s*[,，]?\s*/gi, '');
    // 3) 단독으로 남은 "위키피디아", "위키디피아", "Wikipedia" 단어 제거
    cleaned = cleaned.replace(/\b(?:위키피디아|위키디피아|Wikipedia)\b/gi, '');
    cleaned = cleaned.replace(/(?:위키피디아|위키디피아)/g, '');
    // 4) 빈 괄호 "()" 또는 "[]" 정리
    cleaned = cleaned.replace(/[\(\[\{]\s*[\)\]\}]/g, '');
    // 5) 문두의 어색한 쉼표나 다중 공백 정리
    cleaned = cleaned.replace(/^\s*[,，]\s*/, '').replace(/\s{2,}/g, ' ').trim();
    return cleaned;
  }
  if (Array.isArray(val)) {
    return val.map(item => sanitizeMetaSourceMentions(item));
  }
  if (typeof val === 'object') {
    const res = {};
    for (const [k, v] of Object.entries(val)) {
      res[k] = sanitizeMetaSourceMentions(v);
    }
    return res;
  }
  return val;
}

export function normalizeSlideDeck(deck) {
  if (!deck || !Array.isArray(deck.slides)) return deck;
  if (deck.type === 'jpg_deck') {
    deck.total_slides = deck.slides.length;
    return deck;
  }
  const isSixSlideDeck = deck.slides.length >= 6 || deck.slides[0]?.slide_no === 0 || String(deck.slides[0]?.category_tag || '').includes('직관');
  deck.slides.forEach((slide, idx) => {
    if (!slide) return;
    if (isSixSlideDeck && slide.slide_no === undefined) {
      slide.slide_no = idx;
    }
    if (slide.visual_component) {
      if (slide.visual_component.summary_cards && !slide.visual_component.cards) {
        slide.visual_component.cards = slide.visual_component.summary_cards;
        slide.visual_component.type = slide.visual_component.type || 'summary_cards';
      }
      if (slide.visual_component.items && !slide.visual_component.cards) {
        slide.visual_component.cards = slide.visual_component.items;
        slide.visual_component.type = slide.visual_component.type || 'summary_cards';
      }
      if (Array.isArray(slide.visual_component)) {
        slide.visual_component = {
          type: 'summary_cards',
          cards: slide.visual_component
        };
      }
    }
  });
  deck.total_slides = deck.slides.length;
  // 🛡️ 위키피디아/Wikipedia 등 시스템 내부 메타 출처명 및 bare/미닫힘 LaTeX 정제
  return sanitizeSlideDeckMath(sanitizeMetaSourceMentions(deck));
}

async function getRecentLockscreenSlide(title) {
  try {
    const row = await dbQuery.get("SELECT value FROM app_session WHERE key = 'recent_lockscreen_slides'");
    if (row && row.value) {
      const list = JSON.parse(row.value);
      if (Array.isArray(list)) {
        const clean = String(title).trim();
        const found = list.find(item => item.title === clean || item.id === clean) || null;
        if (found && found.slide_deck) {
          found.slide_deck = normalizeSlideDeck(found.slide_deck);
        }
        return found;
      }
    }
  } catch (err) {
    console.warn('[getRecentLockscreenSlide Error]:', err.message);
  }
  return null;
}

async function saveRecentLockscreenSlide(title, slideDeck, slideUrl = null, slideName = null) {
  try {
    const row = await dbQuery.get("SELECT value FROM app_session WHERE key = 'recent_lockscreen_slides'");
    let list = [];
    if (row && row.value) {
      try {
        list = JSON.parse(row.value);
        if (!Array.isArray(list)) list = [];
      } catch (e) {
        list = [];
      }
    }

    const clean = String(title).trim();
    const existingIndex = list.findIndex(item => item.title === clean || item.id === clean);

    const normalizedDeck = normalizeSlideDeck(slideDeck);

    const entry = {
      title: clean,
      slide_deck: normalizedDeck || null,
      slide_url: slideUrl || null,
      slide_name: slideName || null,
      updatedAt: Date.now()
    };

    if (existingIndex >= 0) {
      list[existingIndex] = { ...list[existingIndex], ...entry };
    } else {
      list.unshift(entry);
    }

    // 드롭다운 토글버튼의 최근 10개 문제 리스트와 일치하도록 최대 10개만 유지 (오래된 슬라이드 자동 소멸)
    if (list.length > MAX_RECENT_LOCKSCREEN_SLIDES) {
      list = list.slice(0, MAX_RECENT_LOCKSCREEN_SLIDES);
    }

    await saveSessionValue('recent_lockscreen_slides', JSON.stringify(list));
    console.log(`[Recent Slides] Cached slide for "${clean}" (Stored: ${list.length}/${MAX_RECENT_LOCKSCREEN_SLIDES})`);
  } catch (err) {
    console.warn('[saveRecentLockscreenSlide Error]:', err.message);
  }
}

// 1. GET /api/topics/:id/slides -> 슬라이드 메타데이터 및 덱 JSON 조회
router.get('/topics/:id/slides', async (req, res) => {
  const topicId = req.params.id;
  try {
    const topic = await resolveTopic(topicId);
    if (!topic) {
      const cleanTitle = String(topicId).trim();
      const recentSlide = await getRecentLockscreenSlide(cleanTitle);

      return res.json({
        topic_id: cleanTitle,
        title: cleanTitle,
        slide_name: recentSlide?.slide_name || null,
        slide_url: recentSlide?.slide_url || null,
        has_file: false,
        slide_deck: normalizeSlideDeck(recentSlide?.slide_deck || null),
        is_generating: activeSlideGenerations.has(cleanTitle)
      });
    }

    let deck = null;
    if (topic.slide_deck_json) {
      try {
        deck = normalizeSlideDeck(JSON.parse(topic.slide_deck_json));
      } catch (e) {
        deck = null;
      }
    }

    res.json({
      topic_id: topic.id,
      title: topic.title,
      slide_name: topic.slide_name || null,
      slide_url: topic.slide_url || null,
      has_file: !!topic.has_file,
      slide_deck: deck,
      is_generating: activeSlideGenerations.has(String(topic.id))
    });
  } catch (err) {
    console.error('[GET /topics/:id/slides Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. GET /api/topics/:id/slides/file -> 슬라이드 파일(PDF/PPTX/이미지) 인라인 스트리밍
router.get('/topics/:id/slides/file', async (req, res) => {
  const topicId = req.params.id;
  try {
    let topic = null;
    const numId = Number(topicId);
    if (!isNaN(numId) && Number.isInteger(numId) && numId > 0) {
      topic = await dbQuery.get(
        `SELECT slide_name, slide_data, slide_url FROM topics WHERE id = ?`,
        [numId]
      );
    } else {
      const cleanTitle = String(topicId).trim();
      topic = await dbQuery.get(
        `SELECT slide_name, slide_data, slide_url FROM topics WHERE title = ? OR ? LIKE ('%' || title || '%') ORDER BY LENGTH(title) DESC LIMIT 1`,
        [cleanTitle, cleanTitle]
      );
    }
    if (!topic || (!topic.slide_data && !topic.slide_url)) {
      return res.status(404).send('등록된 슬라이드 파일이 없습니다.');
    }

    let slideData = topic.slide_data;
    if (topic.slide_url && (!slideData || slideData.length === 0)) {
      return res.redirect(topic.slide_url);
    }

    const fileName = (topic.slide_name || 'slides.pdf').toLowerCase();
    let contentType = 'application/pdf';
    if (fileName.endsWith('.pptx')) {
      contentType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    } else if (fileName.endsWith('.ppt')) {
      contentType = 'application/vnd.ms-powerpoint';
    } else if (fileName.endsWith('.png')) {
      contentType = 'image/png';
    } else if (fileName.endsWith('.jpg') || fileName.endsWith('.jpeg')) {
      contentType = 'image/jpeg';
    } else if (fileName.endsWith('.webp')) {
      contentType = 'image/webp';
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(topic.slide_name || 'slides')}"`);
    res.send(slideData);
  } catch (err) {
    console.error('[GET /topics/:id/slides/file Error]:', err);
    res.status(500).send('슬라이드 파일 스트리밍 중 오류가 발생했습니다.');
  }
});

// 3. POST /api/topics/:id/slides -> NotebookLM 파일 업로드 또는 구글 슬라이드 URL/덱 등록
router.post('/topics/:id/slides', upload.single('slide_file'), async (req, res) => {
  const topicId = req.params.id;
  try {
    let topic = await resolveTopic(topicId);
    if (!topic) {
      // Do NOT create a real topic in DB for slide uploads from lockscreen or non-registered sources.
      // Use a virtual topic object instead.
      const cleanTitle = String(topicId).trim();
      topic = { id: null, title: cleanTitle, slide_url: null, _virtual: true };
      console.log(`[Slide Upload] Virtual topic used (not inserted into DB): "${cleanTitle}"`);
    }

    let slideName = req.file ? req.file.originalname : null;
    let slideData = req.file ? req.file.buffer : null;
    let slideUrl = req.body?.slide_url ? String(req.body.slide_url).trim() : null;
    let slideDeckJson = req.body?.slide_deck_json ? (typeof req.body.slide_deck_json === 'string' ? req.body.slide_deck_json : JSON.stringify(req.body.slide_deck_json)) : null;

    if (slideData && process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const mimeType = req.file?.mimetype || 'application/pdf';
        const blob = await put(`slides/${Date.now()}_${slideName}`, slideData, {
          access: 'public',
          contentType: mimeType,
        });
        slideUrl = blob.url;
        slideData = null;
      } catch (blobErr) {
        console.warn('Vercel Blob upload failed for slide, saving to database:', blobErr.message);
      }
    }

    if (topic.id && !topic._virtual) {
      if (req.file) {
        await dbQuery.run(
          `UPDATE topics SET slide_name = ?, slide_data = ?, slide_url = COALESCE(?, slide_url) WHERE id = ?`,
          [slideName, slideData, slideUrl, topic.id]
        );
      } else if (slideUrl) {
        await dbQuery.run(
          `UPDATE topics SET slide_url = ?, slide_name = COALESCE(slide_name, 'Google Slides') WHERE id = ?`,
          [slideUrl, topic.id]
        );
      }

      if (slideDeckJson) {
        let deckToStore = slideDeckJson;
        try {
          const parsedDeck = JSON.parse(slideDeckJson);
          if (parsedDeck && typeof parsedDeck === 'object') {
            deckToStore = JSON.stringify(normalizeSlideDeck(parsedDeck));
          }
        } catch (parseErr) {
          console.warn('[POST /topics/:id/slides] slide_deck_json normalize skipped:', parseErr?.message || parseErr);
        }
        await dbQuery.run(
          `UPDATE topics SET slide_deck_json = ? WHERE id = ?`,
          [deckToStore, topic.id]
        );
      }
    } else {
      const cleanTitle = String(topic.title || topicId).trim();
      const parsedDeck = slideDeckJson ? JSON.parse(slideDeckJson) : null;
      await saveRecentLockscreenSlide(cleanTitle, parsedDeck, slideUrl, slideName);
    }

    res.json({
      success: true,
      message: '슬라이드 자료가 성공적으로 등록되었습니다.',
      slide_name: slideName,
      slide_url: slideUrl
    });
  } catch (err) {
    console.error('[POST /topics/:id/slides Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

// 4. DELETE /api/topics/:id/slides -> 슬라이드 자료 삭제
router.delete('/topics/:id/slides', async (req, res) => {
  const topicId = req.params.id;
  try {
    const topic = await resolveTopic(topicId);
    if (!topic) {
      return res.status(404).json({ error: '토픽을 찾을 수 없습니다.' });
    }
    if (topic?.slide_url && process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        await del(topic.slide_url);
      } catch (delErr) {
        console.warn('Failed to delete slide blob:', delErr.message);
      }
    }
    await dbQuery.run(
      `UPDATE topics SET slide_name = NULL, slide_data = NULL, slide_url = NULL, slide_deck_json = NULL WHERE id = ?`,
      [topic.id]
    );
    res.json({ success: true, message: '슬라이드 자료가 초기화되었습니다.' });
  } catch (err) {
    console.error('[DELETE /topics/:id/slides Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

// 5. POST /api/topics/:id/slides/generate -> 토픽 원본 기반 NotebookLM 양식 5-Slide Visual Deck AI 생성
router.post('/topics/:id/slides/generate', async (req, res) => {
  const topicId = req.params.id;
  let activeKey = null;
  try {
    let topic = await resolveTopic(topicId);
    if (!topic) {
      // Do NOT create a real topic in DB for slide generation from lockscreen or non-registered sources.
      // Use a virtual topic object instead to prevent polluting the main topics/schedules tables.
      const cleanTitle = String(topicId).trim();
      topic = { id: null, title: cleanTitle, keywords: cleanTitle, extracted_text: '', category: '기출문제', _virtual: true };
      console.log(`[Slide Gen] Virtual topic used (not inserted into DB): "${cleanTitle}"`);
    }

    activeKey = String(topic.id || topic.title);
    if (activeSlideGenerations.has(activeKey)) {
      return res.status(409).json({ error: '해당 토픽의 슬라이드 덱이 이미 백그라운드에서 작성 중입니다.' });
    }
    activeSlideGenerations.add(activeKey);

    const customSourceText = req.body && req.body.sourceText ? String(req.body.sourceText).trim() : '';
    let sourceText = customSourceText || topic.extracted_text || '';
    if (!sourceText || sourceText.length < 150 || sourceText.includes('수기로 등록한 토픽')) {
      try {
        const fileText = await getTopicText(topic, fileUtils, ocrPlugin, pdfParse);
        if (fileText && fileText.length >= 150 && !fileText.includes('수기로 등록한 토픽')) {
          sourceText = fileText;
        }
      } catch (fErr) {
        console.warn('[Slide Gen] getTopicText fallback error:', fErr);
      }
    }

    // 📚 슬라이드 생성 시 위키피디아 사전 지식 + KCSC 국가건설기준 공식 기준값 조회
    let wikiGrounding = '';
    let kcscGrounding = '';
    try {
      const [wRes, kRes] = await Promise.allSettled([
        getWikipediaKnowledge(`${topic.title} ${topic.keywords || ''}`),
        getKcscVerificationContext(`${topic.title} ${topic.keywords || ''}`, topic.category || '')
      ]);
      if (wRes.status === 'fulfilled') wikiGrounding = wRes.value || '';
      if (kRes.status === 'fulfilled') kcscGrounding = kRes.value || '';
    } catch (gErr) {
      console.warn('[Slide Gen] Grounding lookup error:', gErr.message);
    }

    // 💡 [사용자 특별 지침] 첨부 보고서 텍스트가 없거나 부족한 경우:
    // 위키/KCSC 그라운딩조차 부족한 경우에만 1차 AI 튜터 본문을 사전 생성하고,
    // 그라운딩이 충분한 경우에는 단일 LLM 호출로 즉시 5장 슬라이드 덱을 합성하여 타임아웃을 방지합니다.
    const hasRichGrounding = (wikiGrounding.length + kcscGrounding.length) >= 400;
    if ((!sourceText || sourceText.length < 150 || sourceText.includes('수기로 등록한 토픽')) && !hasRichGrounding) {
      console.log(`[Slide Gen] Generating rich AI Tutor knowledge base for: ${topic.title}`);
      const tutorSysPrompt = `당신은 대한민국 토목/지반/터널 기술사 시험 최고 권위의 기술사 전문 AI 튜터입니다.\n${ENGINEERING_STANDARDS}`;
      const tutorUserPrompt = `${wikiGrounding ? `${wikiGrounding}\n\n` : ''}${kcscGrounding ? `${kcscGrounding}\n\n` : ''}수험생이 [${topic.title}] 주제에 대해 학습하고자 합니다. 기술사 답안지 서술 및 현장 실무 강의 수준으로 다음 항목을 빠짐없이 포함하는 완벽하고 깊이 있는 학술적/실무적 지식 본문을 작성해 주십시오:
1. [개요 및 정의]: 학술적 정의, 출제 빈도, 3대 핵심 키워드, 공학적 의미
2. [거동 메커니즘 및 역학적 원리]: 물리적 메커니즘, 원리 및 거동 모식
3. [KDS 설계기준 및 핵심 지배공식]: 관련 국가건설기준(KDS) 조항, 핵심 지배 수식 및 변수 기호 정의
4. [현장 시공·시험 및 품질관리 착안점]: 현장 시공·시험 절차, 계측 및 품질관리 기준, 문제 발생 시 대책
5. [기술사 답안 차별화 결론 & 실무 제언]: 고득점 팁, 비교표, 최종 총평`;

      try {
        const preferredModel = resolveStageModel('slides', { stage: 'ppt', stageModels: req.body?.stageModels, preferredModel: req.body?.preferredModel || req.query?.preferredModel });
        const tutorKnowledge = await callLLMWithFailover(tutorSysPrompt, tutorUserPrompt, null, 'general', { stage: 'ppt', preferredModel });
        if (tutorKnowledge && tutorKnowledge.length > 200) {
          sourceText = tutorKnowledge;
        }
      } catch (tutorErr) {
        console.warn('[Slide Gen] Failed to generate AI Tutor fallback knowledge:', tutorErr);
      }
    }

    const systemPrompt = `당신은 최고 권위의 대한민국 토목/지반/터널 기술사 전문 수석 프레젠테이션 엔지니어이자 슬라이드 디자이너입니다.
🚨 [시스템 내부 출처명('위키피디아', 'Wikipedia' 등) 본문 노출 전면 금지 철칙 - 극도로 중요!]:
- 슬라이드 제목, 소제목, 본문 설명(bullet_points), 요약 카드(cards), 비교표(table), 직관적 설명(story_analogy, key_takeaway), 엔지니어 노트 등 사용자에게 표출되는 모든 텍스트 본문 어디에서도 '위키피디아', '위키디피아', 'Wikipedia', '위키피디아 정의와 같이', '위키피디아에 따르면', '원보고서에 따르면' 등의 시스템 내부 메타 명칭이나 웹사이트 이름을 직접 언급하거나 적는 것을 극도로 엄격히 금지합니다.
- 오직 순수한 학술 공학 이론, 현상 메커니즘 및 실무적 사실 자체로만 완벽한 해설체 문장을 작성하십시오.
주어진 토픽의 원본 소스, 공학 학술 지식 및 KCSC 국가건설기준을 면밀히 분석하여, 초보자부터 기술사 수험생 및 실무 기술자까지 단번에 핵심을 완벽히 마스터할 수 있는 [0.직관적설명 - 1.서론 - 2.본론① - 3.본론② - 4.본론③ - 5.결론 총 6장 완결형 프레젠테이션 슬라이드 덱]을 JSON으로 생성하십시오.

반드시 다음 6장의 스토리라인을 정확히 준수하여 총 6장의 슬라이드(slide_no: 0 ~ 5)를 순서대로 작성해야 합니다:
- Slide 0 (slide_no: 0): category_tag: "직관적 설명"
  * 목적: 본격적인 공학 정의(Slide 1)에 들어가기 전, **복잡한 수식이나 딱딱한 한자어를 배제하고 이 주제의 본질과 작동 원리를 가장 쉽고 명쾌하게 이해시키는 직관적 개념 시트**입니다.
  * 어조 및 문구 절대 규칙:
    - 제목(title)이나 본문에 "초등학생도~", "1분 만에~", "~대작전!", "마법의~", "~해요/랍니다" 같은 유치하거나 과장된 수식어를 **절대 사용하지 마십시오**.
    - 담백하고 정돈된 해설체(예: "~의 직관적 이해", "~합니다")를 유지하되, **내용 자체를 일상적인 비유와 쉬운 언어로 풀어내어** 누구나 단번에 원리를 파악할 수 있게 작성하십시오.
  * 동적 내부 구성 규칙 (토픽 성격에 맞춰 간결하게 구성):
    - "story_analogy": 이 기술/시험/현상의 핵심 원리를 일상적 비유로 1~2문장으로 명쾌하게 요약한 설명
    - **비교형 토픽인 경우** (예: A법과 B법, 배수와 비배수 등 두 가지 이상의 개념을 비교하는 주제):
      visual_component에 "type": "table" 형식으로 table: { "headers": ["비교 구분", "대상 A", "대상 B"], "rows": [["직관적 비유", "...", "..."], ["힘/거동 원리", "...", "..."], ["핵심 차이점", "...", "..."], ["현장 적용 목적", "...", "..."]] }을 생성하여 한눈에 비교되도록 하십시오.
    - **단일 원리·공법·메커니즘 토픽인 경우**:
      주제 특성에 맞춰 visual_component.table (구분 | 직관적 비유 | 실제 공학적 의미 비교표) 또는 bullet_points (원인/상황 → 작동 원리 → 현장 적용 효과의 간결한 3단계 핵심 정리)로 군더더기 없이 구성하십시오.
- Slide 1 (slide_no: 1): category_tag: "서론 | 개요 & 핵심 정의" (토픽의 공학적 정의, 출제 빈도, 3대 핵심 키워드 배지, 발표 및 학습 목적)
- Slide 2 (slide_no: 2): category_tag: "본론 ① | 거동 메커니즘 & 작도 원리" (물리적 거동 원리. 물리적·역학적 곡선 거동이나 변수 간 상관관계가 핵심인 토픽인 경우 visual_component에 동적 인터랙티브 차트("type": "chart", "chart": { "title": "...", "xAxisLabel": "...", "yAxisLabel": "...", "description": "...", "lines": [{"name": "...", "dataKey": "y1", "stroke": "#38bdf8"}], "data": [{"x": "0", "y1": 0}, ...] }) 형식을 적극 생성하십시오. 그래프보다 텍스트 비교가 적합한 경우 3단 카드("type": "summary_cards", "cards": [...])를 사용하십시오.)
- Slide 3 (slide_no: 3): category_tag: "본론 ② | KDS 설계기준 & 핵심 지배공식" (국가건설기준 KDS 조항, 핵심 공식 수식 KaTeX 포맷($...$), 매개변수 정의 및 물리적 의미)
- Slide 4 (slide_no: 4): category_tag: "본론 ③ | 실무 해석 및 현장 시공·품질관리" (단계별 시공 절차 플로우, 문제 발생 시 대책 및 허용 기준/안전율, 현장 체크포인트)
- Slide 5 (slide_no: 5): category_tag: "결론 | 기술사 답안 결론 & 실무 제언" (고득점 차별화 포인트, 핵심 비교 매트릭스 표, 최종 총평 및 실무 제언)

${LATEX_PROMPT_INSTRUCTIONS}

[수식 표기 절대 철칙]:
- 본문, 요약 카드(visual_component.cards), 비교표(visual_component.table), 인터랙티브 차트(visual_component.chart)에 포함되는 모든 수식, 변수 기호, 그리스 문자, 좌표형 수식(예: "($\\sigma_x, \\tau_{xy}$)")은 반드시 여는 달러와 닫는 달러 쌍($...$)으로 감싸서 표준 KaTeX 수식으로 표기하십시오.
- 위 지침 10항의 \\text{...} 단위 표기는 오직 $...$ 수식 내부에서만 사용하십시오. 수식 밖 일반 문장이나 괄호 안 단위는 kPa, mm/day처럼 평문으로 쓰고, 지수/분수가 포함된 단위는 $\\text{kN/m}^2$처럼 전체를 $...$로 감싸십시오.
- 날것의 LaTeX 명령어(\\frac, \\sigma 등)나 닫히지 않은 달러 기호, 유니코드 특수문자를 노출하지 말고 온전한 수식 쌍($...$)으로만 작성하며, visual_component.cards 항목의 본문 키는 content로 통일하십시오.

반드시 아래 JSON 형식으로만 순수 JSON 객체({ ... })를 응답하십시오.

{
  "deck_title": ${JSON.stringify(topic.title)},
  "topic_category": "${topic.category || '토목공학'}",
  "total_slides": 6,
  "slides": [
    {
      "slide_no": 0,
      "category_tag": "직관적 설명",
      "title": "핵심 개념과 원리의 직관적 이해 (유치한 수식어 없이 담백한 제목)",
      "key_takeaway": "핵심 원리를 직관적 비유 한 줄로 명쾌하게 요약",
      "story_analogy": "복잡한 수식 없이 일상적 비유를 통해 현상이나 시험법의 본질을 1~2문장으로 쉽게 설명",
      "visual_component": {
        "type": "table",
        "table": {
          "headers": ["구분", "직관적 비유 / 개념 A", "공학적 의미 / 개념 B"],
          "rows": [
            ["핵심 개념 (비유)", "누구나 직관적으로 이해할 수 있는 쉬운 비유", "대비되는 비유 또는 실제 공학적 현상"],
            ["작동 원리", "힘이나 물이 작용하는 방식", "대비되는 작동 방식 또는 거동 특성"],
            ["실무 목적", "왜 이 방식/원리를 사용하는가", "현장 적용 및 설계 반영 목적"]
          ]
        }
      },
      "bullet_points": [
        { "title": "핵심 포인트 1", "desc": "쉽고 간결한 설명...", "badge": "개념" },
        { "title": "핵심 포인트 2", "desc": "쉽고 간결한 설명...", "badge": "원리" },
        { "title": "핵심 포인트 3", "desc": "쉽고 간결한 설명...", "badge": "목적" }
      ]
    },
    {
      "slide_no": 1,
      "category_tag": "서론 | 개요 & 핵심 정의",
      "title": "슬라이드 1 제목",
      "key_takeaway": "한 줄 핵심 결론 요약",
      "bullet_points": [
        { "title": "항목1", "desc": "설명...", "badge": "핵심" },
        { "title": "항목2", "desc": "설명...", "badge": "정의" },
        { "title": "항목3", "desc": "설명...", "badge": "출제기준" }
      ],
      "visual_component": {
        "type": "summary_cards",
        "cards": [
          { "label": "핵심 파라미터", "content": "파라미터 정의 및 물리적 의미 설명", "highlight": true },
          { "label": "지배 수식", "content": "수식 및 적용 조건 설명", "highlight": false },
          { "label": "판정 기준", "content": "설계 기준값 및 안전율 판정 요건", "highlight": false }
        ]
      },
      "engineer_note": "기술사 답안 작성 시 1단락 개요 서술 요령"
    }
  ]
}`;

    const userPrompt = `[토픽 제목]: ${topic.title}
[키워드]: ${topic.keywords || ''}
${wikiGrounding ? `\n${wikiGrounding}\n` : ''}
${kcscGrounding ? `\n${kcscGrounding}\n` : ''}
[AI 튜터 전문 지식 및 상세 소스 텍스트]:
${(sourceText || '국가건설기준(KDS) 및 토목/지반 기술사 전문 지식을 종합하여 작성하십시오.').slice(0, 7000)}`;

    const slidePrefModel = resolveStageModel('slides', { stage: 'ppt', stageModels: req.body?.stageModels, preferredModel: req.body?.preferredModel || req.query?.preferredModel });
    const responseText = await callLLMWithFailover(systemPrompt, userPrompt, null, 'slides', { temperature: 0.2, stage: 'ppt', preferredModel: slidePrefModel });
    let cleanDeckJson = (responseText || '').trim();
    const firstBraceIdx = cleanDeckJson.indexOf('{');
    const lastBraceIdx = cleanDeckJson.lastIndexOf('}');
    if (firstBraceIdx !== -1 && lastBraceIdx > firstBraceIdx) {
      cleanDeckJson = cleanDeckJson.substring(firstBraceIdx, lastBraceIdx + 1);
    }
    let parsedDeck = parseLlmJson(cleanDeckJson);

    if (parsedDeck && parsedDeck.slides && Array.isArray(parsedDeck.slides)) {
      parsedDeck = normalizeSlideDeck(parsedDeck);
      const deckJsonStr = JSON.stringify(parsedDeck);
      // Only persist to DB for real (registered) topics with a valid numeric id
      if (topic.id && !topic._virtual) {
        await dbQuery.run(
          `UPDATE topics SET slide_deck_json = ? WHERE id = ?`,
          [deckJsonStr, topic.id]
        );
      } else {
        // 드롭다운 토글버튼의 최근 10개 문제 리스트와 일치하도록 최대 10개까지만 보관 (영구보관 X)
        const cleanTitle = String(topic.title || topicId).trim();
        await saveRecentLockscreenSlide(cleanTitle, parsedDeck);
      }
      return res.json({
        success: true,
        slide_deck: parsedDeck,
        cached: false
      });
    } else {
      throw new Error('AI 슬라이드 덱 JSON 파싱 실패');
    }
  } catch (err) {
    console.error('[POST /topics/:id/slides/generate Error]:', err);
    res.status(500).json({ error: err.message });
  } finally {
    if (activeKey) {
      activeSlideGenerations.delete(activeKey);
    }
  }
});

export default router;
