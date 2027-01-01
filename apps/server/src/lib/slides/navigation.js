import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';
import {
  readZipEntries,
  parseRelationships,
  resolveTarget,
  relsPathFor,
  decodeXml,
  inspectPptx
} from './pptx.js';
import { resolveStorageKey } from './storage.js';
import { extractPdfNavigation, sanitizeExternalUrl } from '../pdfProcessing/pdfNavigation.js';
import { autoMapSectionCandidates } from '../pdfProcessing/pdfAcademicMapping.js';
import { getAccessibleCourseIds } from '../entitlements.js';

export const SLIDE_NAVIGATION_VERSION = 1;

const DEFAULT_SLIDE_WIDTH = 12192000;
const DEFAULT_SLIDE_HEIGHT = 6858000;

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round(value, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(Number(value || 0) * factor) / factor;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function local(node) {
  return String(node?.name || '').split(':').pop().toLowerCase();
}

function children(node) {
  return (node?.children || []).filter(child => child?.type === 'tag');
}

function child(node, name) {
  const wanted = name.toLowerCase();
  return children(node).find(item => local(item) === wanted) || null;
}

function descendants(node, name, out = []) {
  for (const item of children(node)) {
    if (local(item) === name.toLowerCase()) out.push(item);
    descendants(item, name, out);
  }
  return out;
}

function attr(node, name) {
  if (!node?.attribs) return null;
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(node.attribs)) {
    const keyLocal = key.split(':').pop().toLowerCase();
    if (key.toLowerCase() === wanted || keyLocal === wanted) return value;
  }
  return null;
}

function relIdAttr(node) {
  if (!node?.attribs) return null;
  for (const [key, value] of Object.entries(node.attribs)) {
    const parts = key.toLowerCase().split(':');
    if (parts.length === 2 && parts[1] === 'id') return value;
  }
  return attr(node, 'r:id') || null;
}

function loadXml(xml) {
  if (!xml) return null;
  const $ = cheerio.load(xml, { xmlMode: true });
  const root = $('*').first()[0] || null;
  return { $, root };
}

function normalize(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function identityMatrix() {
  return [1, 0, 0, 1, 0, 0];
}

// Matrix format [a, b, c, d, e, f]: x' = a*x + c*y + e, y' = b*x + d*y + f.
function multiplyMatrices(left, right) {
  return [
    left[0] * right[0] + left[2] * right[1],
    left[1] * right[0] + left[3] * right[1],
    left[0] * right[2] + left[2] * right[3],
    left[1] * right[2] + left[3] * right[3],
    left[0] * right[4] + left[2] * right[5] + left[4],
    left[1] * right[4] + left[3] * right[5] + left[5]
  ];
}

function combineMatrices(...matrices) {
  return matrices.reduce((acc, matrix) => multiplyMatrices(acc, matrix), identityMatrix());
}

function transformPoint(matrix, x, y) {
  return [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
}

function parseXfrm(xfrmNode) {
  if (!xfrmNode) return null;
  const off = child(xfrmNode, 'off');
  const ext = child(xfrmNode, 'ext');
  if (!off || !ext) return null;
  const x = num(attr(off, 'x'));
  const y = num(attr(off, 'y'));
  const w = Math.max(0, num(attr(ext, 'cx')));
  const h = Math.max(0, num(attr(ext, 'cy')));
  const chOff = child(xfrmNode, 'chOff');
  const chExt = child(xfrmNode, 'chExt');
  return {
    x, y, w, h,
    rot: num(attr(xfrmNode, 'rot')) / 60000,
    flipH: String(attr(xfrmNode, 'flipH') || '').toLowerCase() === 'true' || attr(xfrmNode, 'flipH') === '1',
    flipV: String(attr(xfrmNode, 'flipV') || '').toLowerCase() === 'true' || attr(xfrmNode, 'flipV') === '1',
    chX: chOff ? num(attr(chOff, 'x')) : 0,
    chY: chOff ? num(attr(chOff, 'y')) : 0,
    chW: chExt ? num(attr(chExt, 'cx')) : w,
    chH: chExt ? num(attr(chExt, 'cy')) : h
  };
}

function centeredTransform(cx, cy, rotDegrees, flipH, flipV) {
  const radians = (rotDegrees || 0) * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const flip = [flipH ? -1 : 1, 0, 0, flipV ? -1 : 1, 0, 0];
  const rotate = [cos, sin, -sin, cos, 0, 0];
  const toCenter = [1, 0, 0, 1, cx, cy];
  const fromCenter = [1, 0, 0, 1, -cx, -cy];
  return combineMatrices(toCenter, rotate, flip, fromCenter);
}

function shapeMatrix(transform) {
  if (!transform) return identityMatrix();
  const cx = transform.x + transform.w / 2;
  const cy = transform.y + transform.h / 2;
  const rotate = centeredTransform(cx, cy, transform.rot, transform.flipH, transform.flipV);
  return combineMatrices(rotate, [1, 0, 0, 1, transform.x, transform.y]);
}

function groupMatrix(transform) {
  if (!transform) return identityMatrix();
  const sx = transform.chW > 0 && transform.w > 0 ? transform.w / transform.chW : 1;
  const sy = transform.chH > 0 && transform.h > 0 ? transform.h / transform.chH : 1;
  const base = [sx, 0, 0, sy, transform.x - transform.chX * sx, transform.y - transform.chY * sy];
  const cx = transform.x + transform.w / 2;
  const cy = transform.y + transform.h / 2;
  const rotate = centeredTransform(cx, cy, transform.rot, transform.flipH, transform.flipV);
  return combineMatrices(rotate, base);
}

function normalizedRectFromPoints(points, slideWidth, slideHeight) {
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  const x1 = clamp(Math.min(...xs) / slideWidth, 0, 1);
  const x2 = clamp(Math.max(...xs) / slideWidth, 0, 1);
  const y1 = clamp(Math.min(...ys) / slideHeight, 0, 1);
  const y2 = clamp(Math.max(...ys) / slideHeight, 0, 1);
  if (x2 - x1 < 0.003 || y2 - y1 < 0.003) return null;
  return { x: round(x1), y: round(y1), w: round(x2 - x1), h: round(y2 - y1) };
}

function matrixRect(matrix, transform, sub = { x: 0, y: 0, w: transform.w, h: transform.h }, slideWidth, slideHeight) {
  const x1 = sub.x;
  const y1 = sub.y;
  const x2 = x1 + sub.w;
  const y2 = y1 + sub.h;
  const points = [
    transformPoint(matrix, x1, y1),
    transformPoint(matrix, x2, y1),
    transformPoint(matrix, x2, y2),
    transformPoint(matrix, x1, y2)
  ];
  return normalizedRectFromPoints(points, slideWidth, slideHeight);
}

function unitShapeMatrix(matrix, transform, slideWidth, slideHeight) {
  return {
    rect: (u0, v0, u1, v1) => {
      const x1 = transform.x + transform.w * u0;
      const y1 = transform.y + transform.h * v0;
      const x2 = transform.x + transform.w * u1;
      const y2 = transform.y + transform.h * v1;
      const points = [
        transformPoint(matrix, x1, y1),
        transformPoint(matrix, x2, y1),
        transformPoint(matrix, x2, y2),
        transformPoint(matrix, x1, y2)
      ];
      return normalizedRectFromPoints(points, slideWidth, slideHeight);
    }
  };
}

function textOf(node) {
  if (!node) return '';
  return descendants(node, 't').map(item => decodeXml(item.children?.filter(c => c.type === 'text').map(c => c.data).join('') || '')).join('').trim();
}

function extractTextFromRun(runNode) {
  const t = child(runNode, 't');
  if (!t) return '';
  return decodeXml((t.children || []).filter(c => c.type === 'text').map(c => c.data).join(''));
}

function shapeLabelFromNode(cNvPr, fallback = '') {
  const name = attr(cNvPr, 'name');
  const descr = attr(cNvPr, 'descr');
  return String(name || descr || fallback || '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

function lowerStartsWith(value, prefix) {
  return String(value || '').toLowerCase().startsWith(prefix);
}

function normalizeAction(raw) {
  return String(raw || '').trim();
}

function parseAction(raw) {
  const action = normalizeAction(raw);
  if (!action) return null;
  const lower = action.toLowerCase();
  if (lower.startsWith('ppaction://hlinkshowjump')) {
    const query = action.split('?')[1] || '';
    const params = new URLSearchParams(query);
    const jump = String(params.get('jump') || '').toLowerCase();
    if (jump === 'firstslide' || jump === 'first') return { type: 'first-slide' };
    if (jump === 'lastslide' || jump === 'last') return { type: 'last-slide' };
    if (jump === 'nextslide' || jump === 'next') return { type: 'next-slide' };
    if (jump === 'previousslide' || jump === 'previous') return { type: 'previous-slide' };
    if (jump === 'lastslideviewed') return { type: 'last-viewed' };
    return { type: 'unsupported', action };
  }
  if (lower.startsWith('ppaction://hlinksldjump')) return { type: 'slide-relationship' };
  if (lower.startsWith('ppaction://')) return { type: 'unsupported', action };
  return null;
}

function resolveExternalTarget(target) {
  const clean = String(target || '').trim();
  if (!clean) return null;
  return sanitizeExternalUrl(clean);
}

function resolveHyperlink(node, rels, { slidePath, slidePathMap, unsupportedActions, sourceSlideNumber }) {
  if (!node) return null;
  const rid = relIdAttr(node);
  const rawAction = normalizeAction(attr(node, 'action'));
  const tooltip = attr(node, 'tooltip') ? decodeXml(String(attr(node, 'tooltip'))).slice(0, 300) : null;
  const rel = rid ? rels.get(rid) || null : null;
  const parsedAction = parseAction(rawAction);

  if (parsedAction?.type === 'unsupported') {
    if (lowerStartsWith(parsedAction.action, 'ppaction://hlinkfile') && rel) {
      const url = resolveExternalTarget(rel.target);
      if (url) return { destinationType: 'external', url, targetOriginalSlide: null, action: rawAction, tooltip };
    }
    const key = parsedAction.action.slice(0, 80) || 'unsupported';
    unsupportedActions[key] = (unsupportedActions[key] || 0) + 1;
    return null;
  }
  if (parsedAction?.type === 'slide-relationship') {
    if (!rel) return null;
    const targetPath = resolveTarget(path.posix.dirname(slidePath), rel.target);
    const targetIndex = slidePathMap.get(String(targetPath || '').toLowerCase());
    if (!targetIndex) return null;
    return { destinationType: 'slide', targetOriginalSlide: targetIndex, url: null, action: rawAction, tooltip };
  }
  if (parsedAction && parsedAction.type !== 'slide-relationship') {
    return { destinationType: parsedAction.type, targetOriginalSlide: null, url: null, action: rawAction, tooltip };
  }
  if (rel) {
    const relType = String(rel.type || '').toLowerCase();
    const targetMode = String(rel.targetMode || '').toLowerCase();
    if (/\/slide$/.test(relType) && !/slideshow/.test(relType)) {
      const targetPath = resolveTarget(path.posix.dirname(slidePath), rel.target);
      const targetIndex = slidePathMap.get(String(targetPath || '').toLowerCase());
      if (targetIndex) return { destinationType: 'slide', targetOriginalSlide: targetIndex, url: null, action: rawAction || null, tooltip };
    }
    if (targetMode === 'external' || /hyperlink/.test(relType) || /^https?:\/\//i.test(rel.target || '')) {
      const url = resolveExternalTarget(rel.target);
      if (url) return { destinationType: 'external', url, targetOriginalSlide: null, action: rawAction || null, tooltip };
      const key = `blocked-url:${String(rel.target || '').slice(0, 40)}`;
      unsupportedActions[key] = (unsupportedActions[key] || 0) + 1;
      return null;
    }
  }
  return null;
}

function linkLabel(node, fallback) {
  if (!node) return fallback;
  const cNvPr = child(node, 'cNvPr') || descendants(node, 'cNvPr')[0];
  const alt = attr(cNvPr, 'descr');
  if (alt) return decodeXml(alt).slice(0, 200);
  return fallback;
}

function extractRunLinks(txBody, matrix, transform, shapeRect, slideWidth, slideHeight, context, sourceMeta) {
  const links = [];
  if (!txBody || !transform) return links;
  const paragraphs = children(txBody).filter(item => local(item) === 'p');
  if (!paragraphs.length) return links;
  const bodyPr = child(txBody, 'bodyPr');
  const leftInset = num(attr(bodyPr, 'lIns'), 91440);
  const rightInset = num(attr(bodyPr, 'rIns'), 91440);
  const topInset = num(attr(bodyPr, 'tIns'), 45720);
  const bottomInset = num(attr(bodyPr, 'bIns'), 45720);
  const innerW = Math.max(1, transform.w - leftInset - rightInset);
  const innerH = Math.max(1, transform.h - topInset - bottomInset);
  const innerStartX = leftInset;
  const innerStartY = topInset;
  const mapUnit = (u0, v0, u1, v1) => {
    const x1 = innerStartX + innerW * u0;
    const y1 = innerStartY + innerH * v0;
    const x2 = innerStartX + innerW * u1;
    const y2 = innerStartY + innerH * v1;
    const points = [
      transformPoint(matrix, x1, y1),
      transformPoint(matrix, x2, y1),
      transformPoint(matrix, x2, y2),
      transformPoint(matrix, x1, y2)
    ];
    return normalizedRectFromPoints(points, slideWidth, slideHeight);
  };
  const paragraphCount = Math.max(1, paragraphs.length);
  paragraphs.forEach((paragraph, paragraphIndex) => {
    const runNodes = children(paragraph).filter(item => local(item) === 'r' || local(item) === 'fld');
    const runData = runNodes.map(runNode => ({ runNode, text: extractTextFromRun(runNode) }));
    const totalLength = runData.reduce((sum, item) => sum + item.text.length, 0);
    let cursor = 0;
    for (const item of runData) {
      const rPr = child(item.runNode, 'rPr');
      const hlink = rPr ? child(rPr, 'hlinkClick') : null;
      if (hlink && item.text.trim()) {
        const destination = resolveHyperlink(hlink, context.rels, context);
        if (destination) {
          const startRatio = totalLength > 0 ? cursor / totalLength : 0;
          const endRatio = totalLength > 0 ? (cursor + item.text.length) / totalLength : 1;
          const v0 = paragraphIndex / paragraphCount;
          const v1 = (paragraphIndex + 1) / paragraphCount;
          const rect = mapUnit(startRatio, v0, endRatio, v1)
            || unitShapeMatrix(matrix, transform, slideWidth, slideHeight).rect(0, v0, 1, v1);
          if (rect) {
            links.push({
              ...destination,
              rect,
              shapeRect,
              sourceElement: 'text-run',
              sourceSlide: sourceMeta.slideNumber,
              shapeId: sourceMeta.shapeId,
              shapeName: sourceMeta.shapeName,
              label: item.text.trim().slice(0, 200)
            });
          }
        }
      }
      cursor += item.text.length;
    }
  });
  return links;
}

function extractShapeText(txBody) {
  if (!txBody) return { text: '', maxFontSize: 0 };
  const paragraphs = children(txBody).filter(item => local(item) === 'p');
  let maxFontSize = 0;
  const lines = [];
  for (const paragraph of paragraphs) {
    const texts = [];
    for (const item of children(paragraph)) {
      if (!['r', 'fld', 'br'].includes(local(item))) continue;
      if (local(item) === 'br') { texts.push('\n'); continue; }
      const text = extractTextFromRun(item);
      if (text) texts.push(text);
      const rPr = child(item, 'rPr');
      if (rPr) maxFontSize = Math.max(maxFontSize, num(attr(rPr, 'sz'), 0));
    }
    const pPr = child(paragraph, 'pPr');
    const defRPr = pPr ? child(pPr, 'defRPr') : null;
    if (defRPr) maxFontSize = Math.max(maxFontSize, num(attr(defRPr, 'sz'), 0));
    const line = texts.join('').trim();
    if (line) lines.push(line);
  }
  return { text: lines.join('\n').trim(), maxFontSize };
}

function shapeKind(tag) {
  if (tag === 'pic') return 'image';
  if (tag === 'graphicframe') return 'graphic-frame';
  if (tag === 'cxnsp') return 'connector';
  return 'shape';
}

function processSlideShapes(slideRootNode, context, slideWidth, slideHeight) {
  const state = {
    links: [],
    blocks: [],
    errors: []
  };
  if (!slideRootNode) return state;
  const cSld = child(slideRootNode, 'cSld');
  const spTree = cSld ? child(cSld, 'spTree') : null;
  if (!spTree) return state;

  const visit = (node, parentMatrix) => {
    for (const item of children(node)) {
      const tag = local(item);
      if (tag === 'grpsp') {
        const grpSpPr = child(item, 'grpSpPr');
        const xfrm = grpSpPr ? child(grpSpPr, 'xfrm') : null;
        const transform = parseXfrm(xfrm);
        const gMatrix = transform ? combineMatrices(parentMatrix, groupMatrix(transform)) : parentMatrix;
        visit(item, gMatrix);
        continue;
      }
      if (!['sp', 'pic', 'graphicframe', 'cxnsp'].includes(tag)) continue;
      let nvNode = null;
      if (tag === 'sp') nvNode = child(item, 'nvSpPr');
      else if (tag === 'pic') nvNode = child(item, 'nvPicPr');
      else if (tag === 'graphicframe') nvNode = child(item, 'nvGraphicFramePr');
      else if (tag === 'cxnsp') nvNode = child(item, 'nvCxnSpPr');
      const cNvPr = nvNode ? child(nvNode, 'cNvPr') : null;
      const spPr = tag === 'graphicframe' ? item : child(item, 'spPr');
      const xfrm = tag === 'graphicframe' ? child(item, 'xfrm') : (spPr ? child(spPr, 'xfrm') : null);
      const transform = parseXfrm(xfrm);
      if (!transform) continue;
      const matrix = combineMatrices(parentMatrix, shapeMatrix(transform));
      const shapeId = attr(cNvPr, 'id') || '';
      const shapeName = shapeLabelFromNode(cNvPr, '');
      const shapeRect = matrixRect(matrix, transform, undefined, slideWidth, slideHeight);
      const textBody = tag === 'sp' ? child(item, 'txBody') : null;
      const shapeText = extractShapeText(textBody);
      const placeholderNode = nvNode ? child(child(nvNode, 'nvPr') || {}, 'ph') : null;
      const placeholderType = placeholderNode ? attr(placeholderNode, 'type') || 'body' : null;
      const label = shapeName || shapeText.text.split('\n')[0] || '';

      if (placeholderType || shapeText.text) {
        if (shapeRect) {
          state.blocks.push({
            text: shapeText.text,
            placeholderType,
            fontSize: shapeText.maxFontSize,
            rect: shapeRect,
            shapeId,
            shapeName,
            order: state.blocks.length
          });
        }
      }

      // Shape-level hyperlink (text boxes, shapes, images, buttons, tables).
      const cNvLink = cNvPr ? child(cNvPr, 'hlinkClick') : null;
      if (cNvLink) {
        const destination = resolveHyperlink(cNvLink, context.rels, context);
        if (destination && shapeRect) {
          state.links.push({
            ...destination,
            rect: shapeRect,
            sourceElement: shapeKind(tag, item),
            sourceSlide: context.slideNumber,
            shapeId,
            shapeName,
            label: linkLabel(item, label || (tag === 'pic' ? 'Image link' : 'Link'))
          });
        }
      }
      if (textBody) {
        const runLinks = extractRunLinks(textBody, matrix, transform, shapeRect, slideWidth, slideHeight, context, {
          slideNumber: context.slideNumber,
          shapeId,
          shapeName
        });
        state.links.push(...runLinks);
      }
    }
  };
  visit(spTree, identityMatrix());
  return state;
}

function parseSections(presentationXml, slideIdOrder) {
  const rawSections = [];
  const re = /<(?:[a-z0-9]+:)?section\b([^>]*)>([\s\S]*?)<\/(?:[a-z0-9]+:)?section>/gi;
  for (const match of String(presentationXml || '').matchAll(re)) {
    const attrs = match[1] || '';
    const nameMatch = attrs.match(/\bname="([^"]*)"/i);
    const name = nameMatch ? decodeXml(nameMatch[1]).trim() : '';
    if (!name) continue;
    const ids = [];
    const sldRe = /<(?:[a-z0-9]+:)?sldId\b[^>]*\bid="([^"]+)"/gi;
    for (const idMatch of match[2].matchAll(sldRe)) ids.push(idMatch[1]);
    const slides = ids.map(id => slideIdOrder.get(id)).filter(Boolean);
    if (slides.length) rawSections.push({ name: name.slice(0, 200), slideNumbers: slides });
  }
  return rawSections;
}

function dedupeLinks(links) {
  const unique = [];
  const seen = new Set();
  for (const link of links) {
    if (!link?.rect) continue;
    const key = [
      link.destinationType,
      link.destinationSlide ?? '',
      link.url || '',
      link.sourceElement,
      Math.round(link.rect.x * 1000),
      Math.round(link.rect.y * 1000),
      Math.round(link.rect.w * 1000),
      Math.round(link.rect.h * 1000)
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(link);
  }
  return unique;
}

function rectOverlapRatio(a, b) {
  if (!a || !b) return 0;
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const minArea = Math.min(a.w * a.h, b.w * b.h) || 1;
  return intersection / minArea;
}

function linksEquivalent(a, b) {
  if (a.destinationType === 'external' || b.destinationType === 'external') {
    return a.destinationType === b.destinationType && a.url === b.url && rectOverlapRatio(a.rect, b.rect) >= 0.45;
  }
  if (rectOverlapRatio(a.rect, b.rect) >= 0.6) return true;
  if (Number.isInteger(Number(a.destinationSlide)) && Number.isInteger(Number(b.destinationSlide))) {
    return Number(a.destinationSlide) === Number(b.destinationSlide) && rectOverlapRatio(a.rect, b.rect) >= 0.45;
  }
  return a.destinationType === b.destinationType && rectOverlapRatio(a.rect, b.rect) >= 0.45;
}

function normalizedWord(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function refineTextRunRect(link, words) {
  if (!link || !link.shapeRect || !Array.isArray(words) || !words.length) return link.rect;
  const target = normalizedWord(link.label);
  if (target.length < 2) return link.rect;
  const pad = 0.012;
  const shape = link.shapeRect;
  const candidates = words
    .filter(word => word && typeof word.t === 'string' && Number.isFinite(word.x) && Number.isFinite(word.y))
    .filter(word => {
      const cx = word.x + word.w / 2;
      const cy = word.y + word.h / 2;
      return cx >= shape.x - pad && cx <= shape.x + shape.w + pad && cy >= shape.y - pad && cy <= shape.y + shape.h + pad;
    })
    .sort((a, b) => (Number(a.line) || 0) - (Number(b.line) || 0) || a.x - b.x);
  if (!candidates.length) return link.rect;
  for (let start = 0; start < candidates.length; start += 1) {
    let combined = '';
    const matched = [];
    for (let index = start; index < candidates.length && matched.length < 40; index += 1) {
      const token = normalizedWord(candidates[index].t);
      if (!token) continue;
      if (!target.startsWith(combined + token) && combined !== target) break;
      combined += token;
      matched.push(candidates[index]);
      if (combined === target) {
        const x = Math.min(...matched.map(word => word.x));
        const y = Math.min(...matched.map(word => word.y));
        const right = Math.max(...matched.map(word => word.x + word.w));
        const bottom = Math.max(...matched.map(word => word.y + word.h));
        return {
          x: round(clamp(x, 0, 1)),
          y: round(clamp(y, 0, 1)),
          w: round(clamp(right, 0, 1) - clamp(x, 0, 1)),
          h: round(clamp(bottom, 0, 1) - clamp(y, 0, 1))
        };
      }
    }
  }
  return link.rect;
}

async function loadPdfLayout(pdfPath) {
  if (!pdfPath || !fs.existsSync(pdfPath)) return null;
  try {
    return await extractPdfNavigation({ filePath: pdfPath, includeNavigation: false });
  } catch (err) {
    console.warn('[slides.navigation] PDF layout extraction skipped:', err?.message || err);
    return null;
  }
}

function chooseSlideTitle(blocks, presentationTitle) {
  if (!blocks?.length) return '';
  const titleBlock = blocks.find(block => block.placeholderType === 'title' || block.placeholderType === 'ctrTitle');
  if (titleBlock?.text?.trim()) return titleBlock.text.replace(/\s+/g, ' ').trim().slice(0, 220);
  const candidates = blocks
    .filter(block => block.text && block.text.length >= 3 && block.text.length <= 220)
    .filter(block => !/^(?:page\s*)?\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$/i.test(block.text.trim()))
    .sort((a, b) => (b.fontSize - a.fontSize) || (a.rect.y - b.rect.y) || (a.order - b.order));
  const preferred = candidates.find(block => block.rect.y < 0.55 && block.fontSize >= 1600)
    || candidates.find(block => block.rect.y < 0.55)
    || candidates[0];
  if (!preferred) return '';
  const text = preferred.text.replace(/\s+/g, ' ').trim();
  if (!text || normalize(text) === normalize(presentationTitle)) return '';
  return text.slice(0, 220);
}

function filterTitleEntries(entries, slideCount) {
  const counts = new Map();
  for (const entry of entries) {
    const key = normalize(entry.title);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const minRepeat = Math.max(3, Math.ceil(slideCount * 0.18));
  const seen = new Set();
  const result = [];
  for (const entry of entries) {
    const key = normalize(entry.title);
    if (!key) continue;
    if ((counts.get(key) || 0) >= minRepeat) continue;
    if (/^(?:contents|table of contents|thank you|questions|appendix|disclaimer|copyright)\b/i.test(entry.title)) continue;
    if (seen.has(`${key}|${entry.pageNumber}`)) continue;
    seen.add(`${key}|${entry.pageNumber}`);
    result.push(entry);
  }
  return result.slice(0, 250);
}

function collectLinkContents(slides) {
  const entries = [];
  for (const slide of slides) {
    const internal = (slide.links || []).filter(link => link.destinationType === 'slide' && Number.isInteger(link.destinationSlide));
    if (internal.length < 2) continue;
    for (const link of internal) {
      if (link.destinationSlide === slide.slideNumber) continue;
      const label = String(link.label || '').replace(/\s+/g, ' ').trim();
      if (label.length < 2 || label.length > 200) continue;
      if (/^(?:back|return|home|contents|table of contents)$/i.test(label)) continue;
      entries.push({
        title: label,
        pageNumber: link.destinationSlide,
        sourceSlide: slide.slideNumber,
        source: 'hyperlink',
        confidence: 0.9
      });
    }
  }
  const seen = new Set();
  return entries.filter(entry => {
    const key = `${normalize(entry.title)}|${entry.pageNumber}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 200);
}

function buildContentsTree({ sectionEntries = [], linkContents = [], titleEntries = [], slideCount }) {
  if (sectionEntries.length) {
    const roots = sectionEntries.map((section, index) => {
      const nextSection = sectionEntries[index + 1];
      const end = nextSection ? nextSection.pageNumber - 1 : slideCount;
      const children = titleEntries
        .filter(entry => entry.pageNumber >= section.pageNumber && entry.pageNumber <= end)
        .map((entry, childIndex) => ({
          id: `slide-title-${entry.pageNumber}-${childIndex + 1}`,
          title: entry.title,
          pageNumber: entry.pageNumber,
          y: null,
          children: []
        }));
      return {
        id: `slide-section-${index + 1}`,
        title: section.name,
        pageNumber: section.pageNumber,
        y: null,
        children
      };
    });
    return roots;
  }
  if (linkContents.length >= 2) {
    return linkContents.map((entry, index) => ({
      id: `slide-link-${index + 1}`,
      title: entry.title,
      pageNumber: entry.pageNumber,
      y: null,
      children: []
    }));
  }
  return titleEntries.map((entry, index) => ({
    id: `slide-title-${index + 1}`,
    title: entry.title,
    pageNumber: entry.pageNumber,
    y: null,
    children: []
  }));
}

function flattenContents(nodes, out = []) {
  for (const node of nodes || []) {
    out.push({
      id: node.id,
      title: node.title,
      pageNumber: node.pageNumber
    });
    flattenContents(node.children || [], out);
  }
  return out;
}

export async function extractPptxNavigation({ filePath, pdfPath = null, renderedSlideCount = null } = {}) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw Object.assign(new Error('Original PowerPoint file is missing from storage.'), { code: 'PPTX_MISSING' });
  }
  const entries = await readZipEntries(filePath, name => (
    name === 'ppt/presentation.xml' ||
    name === 'ppt/_rels/presentation.xml.rels' ||
    /^ppt\/slides\/slide\d+\.xml$/i.test(name) ||
    /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/i.test(name)
  ));
  const presentationXml = entries.get('ppt/presentation.xml')?.toString('utf8') || '';
  if (!presentationXml) throw Object.assign(new Error('Invalid PowerPoint presentation.xml'), { code: 'PPTX_INVALID' });
  const presentationRels = parseRelationships(entries.get('ppt/_rels/presentation.xml.rels')?.toString('utf8'));
  const slideSize = (() => {
    const block = presentationXml.match(/<[^>]*sldSz\b[^>]*\/?>/i);
    const tag = block ? block[0] : '';
    const cx = Number((tag.match(/\bcx="([^"]+)"/i) || [])[1]);
    const cy = Number((tag.match(/\bcy="([^"]+)"/i) || [])[1]);
    return {
      width: Number.isFinite(cx) && cx > 0 ? cx : DEFAULT_SLIDE_WIDTH,
      height: Number.isFinite(cy) && cy > 0 ? cy : DEFAULT_SLIDE_HEIGHT
    };
  })();

  const slideIds = [];
  const sldIdRe = /<[^>]*sldId\b[^>]*\/?>/gi;
  for (const match of presentationXml.matchAll(sldIdRe)) {
    const tag = match[0];
    const id = (tag.match(/\bid="([^"]+)"/i) || [])[1];
    const rid = (tag.match(/\br:id="([^"]+)"/i) || [])[1];
    const rel = rid ? presentationRels.get(rid) : null;
    const resolved = rel?.target ? resolveTarget('ppt', rel.target) : null;
    if (!resolved || !entries.has(resolved)) continue;
    slideIds.push({ slideId: id, slidePath: resolved });
  }
  if (!slideIds.length) {
    const discovered = [...entries.keys()]
      .filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => num((a.match(/(\d+)\.xml$/i) || [])[1]) - num((b.match(/(\d+)\.xml$/) || [])[1]));
    for (const slidePath of discovered) slideIds.push({ slideId: null, slidePath });
  }
  const slidePathMap = new Map();
  const numericSlideIdToIndex = new Map();
  slideIds.forEach((slide, index) => {
    slidePathMap.set(slide.slidePath.toLowerCase(), index + 1);
    if (slide.slideId) numericSlideIdToIndex.set(String(slide.slideId), index + 1);
  });
  const sectionsRaw = parseSections(presentationXml, numericSlideIdToIndex);
  const unsupportedActions = {};

  const originalSlides = [];
  for (let index = 0; index < slideIds.length; index += 1) {
    const slideNumber = index + 1;
    const slidePath = slideIds[index].slidePath;
    const slideXml = entries.get(slidePath)?.toString('utf8') || '';
    const relsXml = entries.get(relsPathFor(slidePath))?.toString('utf8') || '';
    const rels = parseRelationships(relsXml);
    const parsedSlideXml = loadXml(slideXml);
    const root = parsedSlideXml?.root || null;
    const hidden = attr(root, 'show') === '0' || String(attr(root, 'show') || '').toLowerCase() === 'false';
    const context = {
      slideNumber,
      slidePath,
      slidePathMap,
      rels,
      unsupportedActions
    };
    const shapeResult = processSlideShapes(root, context, slideSize.width, slideSize.height);
    const title = chooseSlideTitle(shapeResult.blocks, '');
    originalSlides.push({
      originalSlideNumber: slideNumber,
      hidden,
      title,
      links: shapeResult.links,
      blocks: shapeResult.blocks
    });
  }

  const pdfLayout = await loadPdfLayout(pdfPath);
  const pdfPageCount = pdfLayout?.pages?.length || 0;
  const observedRenderedCount = pdfPageCount > 0 ? pdfPageCount : (Number(renderedSlideCount) || 0);
  const renderedCount = observedRenderedCount > 0 ? observedRenderedCount : Math.max(1, originalSlides.length);

  const originalToRendered = new Map();
  const visibleSlides = originalSlides.filter(slide => !slide.hidden);
  if (renderedCount === originalSlides.length) {
    originalSlides.forEach(slide => originalToRendered.set(slide.originalSlideNumber, slide.originalSlideNumber));
  } else if (visibleSlides.length === renderedCount && visibleSlides.length > 0) {
    visibleSlides.forEach((slide, index) => originalToRendered.set(slide.originalSlideNumber, index + 1));
    for (const slide of originalSlides) {
      if (originalToRendered.has(slide.originalSlideNumber)) continue;
      const nextVisible = originalSlides.find(item => item.originalSlideNumber > slide.originalSlideNumber && !item.hidden);
      const resolved = nextVisible ? originalToRendered.get(nextVisible.originalSlideNumber) : renderedCount;
      originalToRendered.set(slide.originalSlideNumber, resolved || renderedCount);
    }
  } else {
    originalSlides.forEach((slide, index) => {
      originalToRendered.set(slide.originalSlideNumber, clamp(index + 1, 1, renderedCount));
    });
  }

  const resolveOriginalSlide = (slideNumber, direction) => {
    if (!slideNumber) return null;
    if (direction) {
      let cursor = slideNumber + direction;
      while (cursor >= 1 && cursor <= originalSlides.length) {
        if (!originalSlides[cursor - 1]?.hidden) return cursor;
        cursor += direction;
      }
      return null;
    }
    return slideNumber >= 1 && slideNumber <= originalSlides.length ? slideNumber : null;
  };

  const renderedSlidesMap = new Map();
  const hiddenSlidesOmittedFromRender = renderedCount !== originalSlides.length;
  for (const slide of originalSlides) {
    if (slide.hidden && hiddenSlidesOmittedFromRender) continue;
    const renderedNumber = originalToRendered.get(slide.originalSlideNumber);
    if (!renderedNumber) continue;
    if (!renderedSlidesMap.has(renderedNumber)) {
      renderedSlidesMap.set(renderedNumber, {
        slideNumber: renderedNumber,
        originalSlideNumber: slide.originalSlideNumber,
        hidden: slide.hidden,
        title: slide.title,
        links: []
      });
    }
  }

  const resolveLinkDestination = (link, sourceOriginal) => {
    const destinationType = link.destinationType;
    if (destinationType === 'external') {
      return { destinationType: 'external', destinationSlide: null, url: link.url };
    }
    if (destinationType === 'last-viewed') {
      return { destinationType: 'last-viewed', destinationSlide: null, url: null };
    }
    let targetOriginal = null;
    if (destinationType === 'slide') targetOriginal = link.targetOriginalSlide;
    else if (destinationType === 'first-slide') targetOriginal = originalSlides.find(slide => !slide.hidden)?.originalSlideNumber || 1;
    else if (destinationType === 'last-slide') {
      const visible = originalSlides.filter(slide => !slide.hidden);
      targetOriginal = visible.length ? visible[visible.length - 1].originalSlideNumber : originalSlides.length;
    } else if (destinationType === 'next-slide') targetOriginal = resolveOriginalSlide(sourceOriginal, 1);
    else if (destinationType === 'previous-slide') targetOriginal = resolveOriginalSlide(sourceOriginal, -1);
    const destinationSlide = targetOriginal ? originalToRendered.get(targetOriginal) : null;
    if (destinationType !== 'slide' && !destinationSlide) return null;
    if (destinationType === 'slide' && !destinationSlide) return null;
    return { destinationType, destinationSlide, url: null };
  };

  for (const slide of originalSlides) {
    if (slide.hidden && hiddenSlidesOmittedFromRender) continue;
    const renderedNumber = originalToRendered.get(slide.originalSlideNumber);
    if (!renderedNumber) continue;
    const bucket = renderedSlidesMap.get(renderedNumber);
    if (!bucket) continue;
    for (const link of slide.links) {
      const resolved = resolveLinkDestination(link, slide.originalSlideNumber);
      if (!resolved) continue;
      if (resolved.destinationSlide != null && (resolved.destinationSlide < 1 || resolved.destinationSlide > renderedCount)) continue;
      bucket.links.push({
        id: `slide-${renderedNumber}-link-${bucket.links.length + 1}`,
        sourceSlide: renderedNumber,
        sourceElement: link.sourceElement || 'shape',
        shapeId: link.shapeId || null,
        shapeName: link.shapeName || null,
        label: String(link.label || '').slice(0, 200),
        rect: link.rect,
        shapeRect: link.shapeRect || null,
        destinationType: resolved.destinationType,
        destinationSlide: resolved.destinationSlide,
        url: resolved.url || null,
        action: link.action || null,
        tooltip: link.tooltip || null
      });
    }
  }

  if (pdfLayout?.pages?.length) {
    for (const bucket of renderedSlidesMap.values()) {
      const pdfPage = pdfLayout.pages[bucket.slideNumber - 1];
      if (!pdfPage?.words?.length) continue;
      for (const link of bucket.links) {
        if (link.sourceElement === 'text-run') link.rect = refineTextRunRect(link, pdfPage.words) || link.rect;
        delete link.shapeRect;
      }
    }
  }

  if (pdfLayout?.pages?.length) {
    for (let index = 0; index < pdfLayout.pages.length; index += 1) {
      const renderedNumber = index + 1;
      if (renderedNumber > renderedCount) break;
      let bucket = renderedSlidesMap.get(renderedNumber);
      if (!bucket) {
        bucket = {
          slideNumber: renderedNumber,
          originalSlideNumber: originalSlides[index]?.originalSlideNumber || renderedNumber,
          hidden: false,
          title: originalSlides[index]?.title || '',
          links: []
        };
        renderedSlidesMap.set(renderedNumber, bucket);
      }
      const pdfPage = pdfLayout.pages[index];
      for (const pdfLink of pdfPage.links || []) {
        if (!pdfLink?.rect) continue;
        let resolved;
        if (pdfLink.type === 'external') {
          const url = resolveExternalTarget(pdfLink.url);
          if (!url) continue;
          resolved = { destinationType: 'external', destinationSlide: null, url, label: 'External link' };
        } else if (pdfLink.type === 'internal' && Number.isInteger(pdfLink.pageNumber)) {
          const target = clamp(pdfLink.pageNumber, 1, renderedCount);
          resolved = { destinationType: 'slide', destinationSlide: target, url: null, label: 'Link to slide ' + target };
        } else continue;
        const candidate = {
          destinationType: resolved.destinationType,
          destinationSlide: resolved.destinationSlide,
          url: resolved.url,
          rect: pdfLink.rect
        };
        if (bucket.links.some(existing => linksEquivalent(existing, candidate))) continue;
        bucket.links.push({
          id: `slide-${renderedNumber}-pdf-link-${bucket.links.length + 1}`,
          sourceSlide: renderedNumber,
          sourceElement: 'pdf-annotation',
          shapeId: null,
          shapeName: null,
          label: resolved.label,
          rect: pdfLink.rect,
          destinationType: resolved.destinationType,
          destinationSlide: resolved.destinationSlide,
          url: resolved.url,
          action: null,
          tooltip: null
        });
      }
    }
  }

  for (const bucket of renderedSlidesMap.values()) {
    bucket.links = dedupeLinks(bucket.links);
  }

  const sectionEntries = sectionsRaw.map(section => {
    const mapped = section.slideNumbers
      .map(number => originalToRendered.get(number))
      .filter(Boolean)
      .sort((a, b) => a - b);
    return mapped.length ? { name: section.name, pageNumber: mapped[0] } : null;
  }).filter(Boolean);

  const slidesForOutput = [];
  for (let renderedNumber = 1; renderedNumber <= renderedCount; renderedNumber += 1) {
    const bucket = renderedSlidesMap.get(renderedNumber);
    const pdfPage = pdfLayout?.pages?.[renderedNumber - 1];
    const original = originalSlides[(bucket?.originalSlideNumber || renderedNumber) - 1];
    slidesForOutput.push({
      slideNumber: renderedNumber,
      originalSlideNumber: bucket?.originalSlideNumber || renderedNumber,
      hidden: Boolean(original?.hidden),
      title: bucket?.title || original?.title || '',
      width: pdfPage?.width || slideSize.width,
      height: pdfPage?.height || slideSize.height,
      links: bucket?.links || [],
      words: pdfPage?.words || []
    });
  }

  const linkContents = collectLinkContents(slidesForOutput);
  const titleEntries = filterTitleEntries(
    slidesForOutput
      .filter(slide => slide.title)
      .map(slide => ({ title: slide.title, pageNumber: slide.slideNumber })),
    renderedCount
  );
  const contents = buildContentsTree({ sectionEntries, linkContents, titleEntries, slideCount: renderedCount });
  const contentsSource = sectionEntries.length ? 'ppt-sections' : (linkContents.length >= 2 ? 'hyperlink-contents' : (titleEntries.length ? 'slide-titles' : 'none'));
  const totalLinks = [...renderedSlidesMap.values()].reduce((sum, slide) => sum + (slide.links?.length || 0), 0);

  const sections = sectionEntries.map((section, index) => ({
    id: `presentation-section-${index + 1}`,
    title: section.name,
    pageStart: section.pageNumber,
    pageEnd: sectionEntries[index + 1] ? Math.max(section.pageNumber, sectionEntries[index + 1].pageNumber - 1) : renderedCount,
    page: section.pageNumber,
    source: 'presentation-section'
  }));

  const hiddenSlides = originalSlides.filter(slide => slide.hidden).map(slide => slide.originalSlideNumber);

  return {
    engine: 'pptx-xml',
    slideCount: renderedCount,
    slideSize,
    contents,
    sections,
    slides: slidesForOutput,
    metadata: {
      extractorVersion: SLIDE_NAVIGATION_VERSION,
      slideSize,
      hiddenSlides,
      originalSlideCount: originalSlides.length,
      renderedSlideCount: renderedCount,
      sections: sectionsRaw,
      contentsSource,
      linkCount: totalLinks,
      unsupportedActions,
      pdfLayoutUsed: Boolean(pdfLayout),
      extractedAt: new Date().toISOString()
    }
  };
}

export async function persistPresentationNavigation(tx, { presentationId, renderVersion = null, navigation }) {
  if (!tx?.presentationNavigation || !tx?.presentationSlideNavigation || !navigation) return;
  const documentData = {
    renderVersion: renderVersion || null,
    slideCount: Number(navigation.slideCount) || 0,
    engine: navigation.engine || 'pptx-xml',
    contents: navigation.contents || [],
    sections: navigation.sections || [],
    metadata: navigation.metadata || {},
    extractedAt: new Date()
  };
  await tx.presentationNavigation.upsert({
    where: { presentationId },
    create: { presentationId, ...documentData },
    update: documentData
  });
  await tx.presentationSlideNavigation.deleteMany({ where: { presentationId } });
  const slides = Array.isArray(navigation.slides) ? navigation.slides : [];
  for (let index = 0; index < slides.length; index += 40) {
    const batch = slides.slice(index, index + 40);
    await tx.presentationSlideNavigation.createMany({
      data: batch.map(slide => ({
        presentationId,
        slideNumber: slide.slideNumber,
        width: slide.width || 0,
        height: slide.height || 0,
        links: slide.links || [],
        words: slide.words || []
      }))
    });
  }
}

export async function loadPresentationNavigation(prisma, presentationId) {
  if (!prisma?.presentationNavigation?.findUnique) return null;
  const document = await prisma.presentationNavigation.findUnique({
    where: { presentationId },
    include: {
      presentation: {
        select: {
          id: true,
          title: true,
          courseId: true,
          volumeId: true,
          moduleId: true,
          fileStorageKey: true,
          pdfKey: true,
          renderVersion: true,
          slideCount: true
        }
      }
    }
  }).catch(() => null);
  if (!document) return null;
  const mappings = prisma.pdfSectionMapping?.findMany
    ? await prisma.pdfSectionMapping.findMany({
        where: { resourceType: 'PRESENTATION', resourceId: presentationId },
        orderBy: [{ pageStart: 'asc' }, { createdAt: 'asc' }]
      }).catch(() => [])
    : [];
  const slides = prisma.presentationSlideNavigation?.findMany
    ? await prisma.presentationSlideNavigation.findMany({
        where: { presentationId },
        select: { slideNumber: true, width: true, height: true },
        orderBy: { slideNumber: 'asc' }
      }).catch(() => [])
    : [];
  return { document, mappings, slides };
}

export async function autoMapPresentationSections(client, {
  presentationId,
  volumeId,
  courseId,
  slideCount,
  navigation = null,
  slideTexts = []
}) {
  const headings = [];
  const seen = new Set();
  const pushHeading = (title, pageNumber) => {
    if (!title || !Number.isInteger(Number(pageNumber))) return;
    const key = `${pageNumber}|${normalize(title)}`;
    if (seen.has(key)) return;
    seen.add(key);
    headings.push({ title, pageNumber: Number(pageNumber) });
  };
  for (const node of flattenContents(navigation?.contents || [])) pushHeading(node.title, node.pageNumber);
  for (const section of navigation?.sections || []) pushHeading(section.title, section.page);
  for (const slide of navigation?.slides || []) pushHeading(slide.title, slide.slideNumber);
  return autoMapSectionCandidates(client, {
    resourceType: 'PRESENTATION',
    resourceId: presentationId,
    volumeId,
    courseId,
    pageCount: slideCount,
    headings,
    pageTexts: slideTexts
  });
}

export async function rebuildPresentationNavigationMetadata(prisma, presentationId, { autoMap = true, extractNavigation = extractPptxNavigation } = {}) {
  const presentation = await prisma.presentation.findUnique({
    where: { id: presentationId },
    select: {
      id: true,
      deletedAt: true,
      courseId: true,
      volumeId: true,
      fileStorageKey: true,
      pdfKey: true,
      renderVersion: true,
      slideCount: true,
      processingStatus: true
    }
  });
  if (!presentation || presentation.deletedAt) {
    throw Object.assign(new Error('Presentation not found.'), { status: 404 });
  }
  if (['PENDING', 'PROCESSING'].includes(String(presentation.processingStatus || '').toUpperCase())) {
    throw Object.assign(new Error('This presentation is currently processing. Wait for rendering to finish before rebuilding navigation.'), { status: 409 });
  }
  let originalPath;
  try {
    originalPath = resolveStorageKey(presentation.fileStorageKey);
  } catch {
    throw Object.assign(new Error('Original PowerPoint storage path is invalid.'), { status: 400, code: 'PPTX_MISSING' });
  }
  if (!fs.existsSync(originalPath)) {
    throw Object.assign(new Error('Original PowerPoint file is missing from storage. Upload a replacement before rebuilding navigation.'), { status: 400, code: 'PPTX_MISSING' });
  }
  let pdfPath = null;
  try {
    if (presentation.pdfKey) {
      const candidate = resolveStorageKey(presentation.pdfKey);
      if (fs.existsSync(candidate)) pdfPath = candidate;
    }
  } catch {
    pdfPath = null;
  }
  const slideTexts = await prisma.presentationSlide.findMany({
    where: { presentationId },
    select: { slideNumber: true, text: true },
    orderBy: { slideNumber: 'asc' }
  }).catch(() => []);
  const navigation = await extractNavigation({
    filePath: originalPath,
    pdfPath,
    renderedSlideCount: Number(presentation.slideCount) || slideTexts.length || 0
  });
  const result = await prisma.$transaction(async tx => {
    await persistPresentationNavigation(tx, {
      presentationId,
      renderVersion: presentation.renderVersion || null,
      navigation
    });
    let mapped = { mappings: [], count: 0 };
    if (autoMap) {
      mapped = await autoMapPresentationSections(tx, {
        presentationId,
        courseId: presentation.courseId || null,
        volumeId: presentation.volumeId || null,
        slideCount: navigation.slideCount,
        navigation,
        slideTexts
      });
    }
    return { mapped };
  }, { timeout: 180_000, maxWait: 30_000 });

  const totalLinks = (navigation.slides || []).reduce((sum, slide) => sum + (slide.links?.length || 0), 0);
  return {
    slideCount: navigation.slideCount,
    contentsCount: flattenContents(navigation.contents || []).length,
    sectionCount: navigation.sections?.length || 0,
    linkCount: totalLinks,
    mappedCount: result.mapped.count,
    reviewCount: (result.mapped.mappings || []).filter(mapping => mapping.reviewRequired).length,
    skippedAutoMapForManual: Boolean(result.mapped.skippedForManualMappings),
    unsupportedActions: navigation.metadata?.unsupportedActions || {},
    pdfLayoutUsed: Boolean(navigation.metadata?.pdfLayoutUsed)
  };
}

export function flattenPresentationContents(nodes, depth = 0, acc = []) {
  for (const node of nodes || []) {
    if (!node?.title) continue;
    acc.push({
      id: node.id || `slide-content-${acc.length + 1}`,
      title: node.title,
      page: Number(node.pageNumber || node.page) || null,
      depth,
      children: Array.isArray(node.children) ? node.children : []
    });
    flattenPresentationContents(node.children || [], depth + 1, acc);
  }
  return acc;
}

const ALLOWED_LINK_DESTINATIONS = new Set([
  'slide',
  'first-slide',
  'last-slide',
  'next-slide',
  'previous-slide',
  'last-viewed',
  'external'
]);

export function sanitizeSlideLinks(links, slideCount = 0, maxLinks = 160) {
  if (!Array.isArray(links)) return [];
  const total = Math.max(0, Number(slideCount) || 0);
  const output = [];
  for (const raw of links) {
    if (!raw || !ALLOWED_LINK_DESTINATIONS.has(raw.destinationType)) continue;
    const rect = raw.rect;
    if (!rect || !['x', 'y', 'w', 'h'].every(key => Number.isFinite(Number(rect[key])))) continue;
    const x1 = clamp(Number(rect.x), 0, 1);
    const y1 = clamp(Number(rect.y), 0, 1);
    const x2 = clamp(Number(rect.x) + Number(rect.w), 0, 1);
    const y2 = clamp(Number(rect.y) + Number(rect.h), 0, 1);
    if (x2 - x1 < 0.004 || y2 - y1 < 0.004) continue;
    const destinationType = raw.destinationType;
    let destinationSlide = null;
    let url = null;
    if (destinationType === 'external') {
      url = sanitizeExternalUrl(raw.url);
      if (!url) continue;
    } else if (destinationType !== 'last-viewed') {
      const target = Number(raw.destinationSlide);
      if (Number.isInteger(target) && target >= 1 && (!total || target <= total)) destinationSlide = target;
      if (destinationType === 'slide' && destinationSlide == null) continue;
    }
    output.push({
      id: String(raw.id || `slide-link-${output.length + 1}`).slice(0, 80),
      sourceSlide: Number(raw.sourceSlide) || null,
      sourceElement: String(raw.sourceElement || 'shape').slice(0, 40),
      shapeId: raw.shapeId ? String(raw.shapeId).slice(0, 60) : null,
      shapeName: raw.shapeName ? String(raw.shapeName).slice(0, 200) : null,
      label: String(raw.label || '').trim().slice(0, 200),
      rect: {
        x: round(x1),
        y: round(y1),
        w: round(x2 - x1),
        h: round(y2 - y1)
      },
      destinationType,
      destinationSlide,
      url,
      tooltip: raw.tooltip ? String(raw.tooltip).slice(0, 300) : null
    });
    if (output.length >= maxLinks) break;
  }
  return output;
}

function mappingsToSections(mappings, source, slideCount) {
  return (mappings || [])
    .slice()
    .sort((a, b) => Number(a.pageStart) - Number(b.pageStart))
    .map((mapping, index) => {
      const pageStart = clamp(Number(mapping.pageStart) || 1, 1, Math.max(1, slideCount));
      const pageEnd = clamp(Number(mapping.pageEnd) || pageStart, pageStart, Math.max(pageStart, slideCount));
      return {
        id: mapping.id || `slide-mapping-${source}-${index + 1}`,
        title: mapping.title || 'Section',
        pageStart,
        pageEnd,
        page: pageStart,
        source,
        moduleId: mapping.moduleId || null,
        topicId: mapping.topicId || null,
        conceptId: mapping.conceptId || null,
        confidence: mapping.confidence ?? null,
        provenance: mapping.provenance || source,
        reviewRequired: Boolean(mapping.reviewRequired),
        manual: source === 'manual'
      };
    });
}

function mappingsToContents(mappings, source) {
  return (mappings || [])
    .slice()
    .sort((a, b) => Number(a.pageStart) - Number(b.pageStart))
    .map((mapping, index) => ({
      id: mapping.id || `slide-mapping-${source}-${index + 1}`,
      title: mapping.title || 'Section',
      pageNumber: Number(mapping.pageStart) || 1,
      y: null,
      source,
      children: []
    }));
}

function derivedSectionsFromContents(contents, slideCount, source) {
  const roots = Array.isArray(contents) ? contents.filter(node => node?.title && Number(node.pageNumber) >= 1) : [];
  return roots.map((node, index) => {
    const page = clamp(Number(node.pageNumber) || 1, 1, Math.max(1, slideCount));
    const next = roots[index + 1];
    const nextPage = next ? clamp(Number(next.pageNumber) || page, 1, Math.max(1, slideCount)) : slideCount + 1;
    return {
      id: node.id || `slide-section-${index + 1}`,
      title: node.title,
      pageStart: page,
      pageEnd: Math.max(page, nextPage - 1),
      page,
      source,
      y: node.y ?? null
    };
  });
}

export function buildPresentationNavigationPayload({
  document = null,
  slides = [],
  mappings = [],
  slideCount = 0,
  presentationId = null
} = {}) {
  const total = Math.max(0, Number(document?.slideCount) || Number(slideCount) || 0);
  const metadata = document?.metadata && typeof document.metadata === 'object' ? document.metadata : {};
  const manualMappings = (mappings || []).filter(map => !map.source || map.source === 'MANUAL');
  const autoMappings = (mappings || []).filter(map => map.source && map.source !== 'MANUAL');
  const extractedContents = Array.isArray(document?.contents) ? document.contents : [];
  const extractedSections = Array.isArray(document?.sections) ? document.sections : [];
  const academicSections = mappingsToSections(autoMappings, 'academic-mapping', total);
  let sections = [];
  let contents = [];
  if (manualMappings.length) {
    sections = mappingsToSections(manualMappings, 'manual', total);
    contents = mappingsToContents(manualMappings, 'manual');
  } else if (extractedContents.length) {
    contents = extractedContents;
    sections = extractedSections.length
      ? extractedSections.map((section, index) => ({
          id: section.id || `presentation-section-${index + 1}`,
          title: section.title,
          pageStart: Number(section.pageStart || section.page || 1),
          pageEnd: Number(section.pageEnd || section.page || section.pageStart || total),
          page: Number(section.page || section.pageStart || 1),
          source: 'presentation-section'
        }))
      : derivedSectionsFromContents(extractedContents, total, metadata.contentsSource || 'contents');
  } else if (academicSections.length) {
    sections = academicSections;
    contents = mappingsToContents(autoMappings, 'academic-mapping');
  }
  const geometry = [];
  const bySlide = new Map((slides || []).map(row => [Number(row.slideNumber), row]));
  for (let slideNumber = 1; slideNumber <= total; slideNumber += 1) {
    const row = bySlide.get(slideNumber);
    geometry.push({
      slideNumber,
      width: Number(row?.width) || 0,
      height: Number(row?.height) || 0,
      hidden: Array.isArray(metadata.hiddenSlides) && metadata.hiddenSlides.includes(slideNumber)
    });
  }
  return {
    resourceType: 'PRESENTATION',
    resourceId: presentationId,
    slideCount: total,
    engine: document?.engine || null,
    hasMetadata: Boolean(document && document.engine && document.engine !== 'unavailable'),
    hasLinks: Number(metadata.linkCount || 0) > 0,
    linkCount: Number(metadata.linkCount || 0),
    contentsSource: metadata.contentsSource || (contents.length ? 'contents' : 'none'),
    navigationError: metadata.error || null,
    contents,
    sections,
    pages: geometry,
    slides: geometry,
    originalSlideCount: Number(metadata.originalSlideCount) || total,
    hiddenSlides: Array.isArray(metadata.hiddenSlides) ? metadata.hiddenSlides : [],
    unsupportedActions: metadata.unsupportedActions && typeof metadata.unsupportedActions === 'object' ? metadata.unsupportedActions : {},
    pdfLayoutUsed: Boolean(metadata.pdfLayoutUsed),
    extractedAt: document?.extractedAt || null,
    autoMappings: autoMappings.map(map => ({
      id: map.id,
      pageStart: map.pageStart,
      pageEnd: map.pageEnd,
      title: map.title,
      moduleId: map.moduleId || null,
      topicId: map.topicId || null,
      conceptId: map.conceptId || null,
      confidence: map.confidence ?? null,
      provenance: map.provenance || 'academic-map',
      reviewRequired: Boolean(map.reviewRequired)
    })),
    manualMappings: manualMappings.map(map => ({
      id: map.id,
      pageStart: map.pageStart,
      pageEnd: map.pageEnd,
      title: map.title,
      moduleId: map.moduleId || null,
      topicId: map.topicId || null,
      conceptId: map.conceptId || null,
      confidence: map.confidence ?? null,
      provenance: map.provenance || 'manual',
      reviewRequired: Boolean(map.reviewRequired)
    }))
  };
}

export async function runAutoMapPresentationSections(prisma, presentationId) {
  const presentation = await prisma.presentation.findUnique({
    where: { id: presentationId },
    select: {
      id: true,
      deletedAt: true,
      courseId: true,
      volumeId: true,
      slideCount: true
    }
  });
  if (!presentation || presentation.deletedAt) {
    throw Object.assign(new Error('Presentation not found.'), { status: 404 });
  }
  const loaded = await loadPresentationNavigation(prisma, presentationId);
  const slideTexts = await prisma.presentationSlide.findMany({
    where: { presentationId },
    select: { slideNumber: true, text: true },
    orderBy: { slideNumber: 'asc' }
  }).catch(() => []);
  const navigation = loaded?.document ? {
    contents: loaded.document.contents || [],
    sections: loaded.document.sections || [],
    slides: slideTexts.map(slide => ({ slideNumber: slide.slideNumber, title: '' }))
  } : null;
  const mapped = await autoMapPresentationSections(prisma, {
    presentationId,
    courseId: presentation.courseId || null,
    volumeId: presentation.volumeId || null,
    slideCount: Number(presentation.slideCount) || slideTexts.length || 0,
    navigation,
    slideTexts
  });
  return {
    mappedCount: mapped.count,
    reviewCount: (mapped.mappings || []).filter(mapping => mapping.reviewRequired).length,
    skippedForManualMappings: Boolean(mapped.skippedForManualMappings)
  };
}

export async function reindexPresentationMetadata(prisma, presentationId, { autoMap = true } = {}) {
  const presentation = await prisma.presentation.findUnique({
    where: { id: presentationId },
    select: {
      id: true,
      deletedAt: true,
      courseId: true,
      volumeId: true,
      fileStorageKey: true,
      pdfKey: true,
      renderVersion: true,
      slideCount: true,
      processingStatus: true
    }
  });
  if (!presentation || presentation.deletedAt) {
    throw Object.assign(new Error('Presentation not found.'), { status: 404 });
  }
  if (['PENDING', 'PROCESSING'].includes(String(presentation.processingStatus || '').toUpperCase())) {
    throw Object.assign(new Error('This presentation is currently processing. Wait for rendering to finish before re-indexing.'), { status: 409 });
  }
  let originalPath;
  try {
    originalPath = resolveStorageKey(presentation.fileStorageKey);
  } catch {
    throw Object.assign(new Error('Original PowerPoint storage path is invalid.'), { status: 400, code: 'PPTX_MISSING' });
  }
  if (!fs.existsSync(originalPath)) {
    throw Object.assign(new Error('Original PowerPoint file is missing from storage. Upload a replacement before re-indexing.'), { status: 400, code: 'PPTX_MISSING' });
  }
  let pdfPath = null;
  try {
    if (presentation.pdfKey) {
      const candidate = resolveStorageKey(presentation.pdfKey);
      if (fs.existsSync(candidate)) pdfPath = candidate;
    }
  } catch {
    pdfPath = null;
  }
  const parsed = await inspectPptx(originalPath);
  const existingSlides = await prisma.presentationSlide.findMany({
    where: { presentationId },
    select: { id: true, slideNumber: true, text: true, notes: true },
    orderBy: { slideNumber: 'asc' }
  });
  const navigation = await extractPptxNavigation({
    filePath: originalPath,
    pdfPath,
    renderedSlideCount: existingSlides.length || Number(presentation.slideCount) || parsed.slides.length
  });
  const originalNumberByRendered = new Map(
    (navigation.slides || []).map(slide => [Number(slide.slideNumber), Number(slide.originalSlideNumber) || Number(slide.slideNumber)])
  );
  const parsedSlideFor = slideNumber => {
    const originalNumber = originalNumberByRendered.get(Number(slideNumber)) || Number(slideNumber);
    return parsed.slides[originalNumber - 1] || null;
  };
  const slideTexts = existingSlides.map(slide => ({
    slideNumber: slide.slideNumber,
    text: parsedSlideFor(slide.slideNumber)?.text || slide.text || ''
  }));
  let updatedTextCount = 0;
  const result = await prisma.$transaction(async tx => {
    for (const slide of existingSlides) {
      const parsedSlide = parsedSlideFor(slide.slideNumber);
      if (!parsedSlide) continue;
      const nextText = parsedSlide.text || '';
      const nextNotes = parsedSlide.notes || '';
      if (nextText !== (slide.text || '') || nextNotes !== (slide.notes || '')) {
        await tx.presentationSlide.update({
          where: { id: slide.id },
          data: { text: nextText || null, notes: nextNotes || null }
        });
        updatedTextCount += 1;
      }
    }
    await persistPresentationNavigation(tx, {
      presentationId,
      renderVersion: presentation.renderVersion || null,
      navigation
    });
    let mapped = { mappings: [], count: 0 };
    if (autoMap) {
      mapped = await autoMapPresentationSections(tx, {
        presentationId,
        courseId: presentation.courseId || null,
        volumeId: presentation.volumeId || null,
        slideCount: navigation.slideCount,
        navigation,
        slideTexts
      });
    }
    return { mapped };
  }, { timeout: 180_000, maxWait: 30_000 });
  const totalLinks = (navigation.slides || []).reduce((sum, slide) => sum + (slide.links?.length || 0), 0);
  return {
    slideCount: navigation.slideCount,
    contentsCount: flattenPresentationContents(navigation.contents || []).length,
    sectionCount: navigation.sections?.length || 0,
    linkCount: totalLinks,
    mappedCount: result.mapped.count,
    reviewCount: (result.mapped.mappings || []).filter(mapping => mapping.reviewRequired).length,
    skippedAutoMapForManual: Boolean(result.mapped.skippedForManualMappings),
    updatedTextCount,
    unsupportedActions: navigation.metadata?.unsupportedActions || {},
    pdfLayoutUsed: Boolean(navigation.metadata?.pdfLayoutUsed)
  };
}

function scoreTitleMatch(query, value) {
  const left = normalize(query);
  const right = normalize(value);
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length >= 4 && (right.includes(left) || left.includes(right))) return 0.82;
  const leftTokens = new Set(left.split(' ').filter(token => token.length > 2));
  const rightTokens = new Set(right.split(' ').filter(token => token.length > 2));
  if (!leftTokens.size || !rightTokens.size) return 0;
  let shared = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) shared += 1;
  return shared / Math.min(leftTokens.size, rightTokens.size);
}

function contentSlideTarget(navigation, query) {
  if (!navigation || !query) return null;
  const entries = [];
  const walk = (nodes, depth = 0) => {
    for (const node of nodes || []) {
      if (node?.title && Number(node.pageNumber) >= 1) {
        entries.push({ title: node.title, page: Number(node.pageNumber), depth });
      }
      walk(node.children || [], depth + 1);
    }
  };
  walk(navigation.contents || []);
  for (const section of navigation.sections || []) {
    if (section?.title && Number(section.page || section.pageStart) >= 1) {
      entries.push({ title: section.title, page: Number(section.page || section.pageStart), depth: 0 });
    }
  }
  let best = null;
  for (const entry of entries) {
    const score = scoreTitleMatch(query, entry.title);
    if (score > (best?.score || 0)) best = { ...entry, score };
  }
  if (best && best.score >= 0.6) return best;
  return null;
}

export async function resolvePresentationForQuestion(prisma, user, {
  courseId = null,
  volumeId = null,
  moduleId = null,
  topicId = null,
  conceptIds = [],
  section = null,
  q = null,
  limit = 5
} = {}) {
  if (!prisma?.presentation?.findMany) return [];
  const allowed = await getAccessibleCourseIds(prisma, user);
  if (Array.isArray(allowed) && !allowed.length) return [];
  if (courseId && Array.isArray(allowed) && !allowed.includes(courseId)) return [];
  const cleanSection = String(section || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const cleanQuery = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const conceptIdList = Array.isArray(conceptIds) ? conceptIds.map(String).filter(Boolean).slice(0, 40) : [];
  const where = {
    deletedAt: null,
    status: 'PUBLISHED',
    processingStatus: 'READY',
    slides: { some: {} },
    ...(courseId ? { courseId } : (Array.isArray(allowed) ? { courseId: { in: allowed } } : {})),
    ...(volumeId ? { volumeId } : {})
  };
  const candidates = await prisma.presentation.findMany({
    where,
    select: {
      id: true,
      title: true,
      courseId: true,
      volumeId: true,
      moduleId: true,
      scope: true,
      slideCount: true,
      module: { select: { id: true, name: true } },
      topicLinks: { select: { topicId: true } },
      conceptLinks: { select: { conceptId: true } },
      navigation: { select: { contents: true, sections: true } }
    },
    orderBy: [{ updatedAt: 'desc' }],
    take: 80
  }).catch(() => []);
  if (!candidates.length) return [];
  const ids = candidates.map(item => item.id);
  const mappings = prisma.pdfSectionMapping?.findMany
    ? await prisma.pdfSectionMapping.findMany({
        where: { resourceType: 'PRESENTATION', resourceId: { in: ids } },
        select: {
          resourceId: true, pageStart: true, pageEnd: true, title: true,
          moduleId: true, topicId: true, conceptId: true, source: true, confidence: true
        }
      }).catch(() => [])
    : [];
  const mappingsByPresentation = new Map();
  for (const mapping of mappings) {
    if (!mappingsByPresentation.has(mapping.resourceId)) mappingsByPresentation.set(mapping.resourceId, []);
    mappingsByPresentation.get(mapping.resourceId).push(mapping);
  }
  const queryText = cleanSection || cleanQuery;
  const scored = candidates.map(candidate => {
    let score = 0;
    let matchType = 'volume';
    const reasons = [];
    const topicIds = new Set((candidate.topicLinks || []).map(link => link.topicId).filter(Boolean));
    const linkedConceptIds = new Set((candidate.conceptLinks || []).map(link => link.conceptId).filter(Boolean));
    const candidateMappings = mappingsByPresentation.get(candidate.id) || [];
    if (moduleId && candidate.moduleId === moduleId) { score += 60; matchType = 'exact'; reasons.push('module'); }
    if (topicId && topicIds.has(topicId)) { score += 48; matchType = 'exact'; reasons.push('topic'); }
    if (conceptIdList.some(id => linkedConceptIds.has(id))) { score += 38; matchType = 'exact'; reasons.push('concept'); }
    if (candidateMappings.some(map => (topicId && map.topicId === topicId) || (moduleId && map.moduleId === moduleId) || conceptIdList.includes(map.conceptId))) {
      score += 24;
      if (matchType !== 'exact') matchType = 'exact';
      reasons.push('mapped section');
    }
    if (candidate.moduleId && moduleId && candidate.scope === 'LEARNING_MODULE') score += 4;
    if (queryText) {
      const titleScore = Math.max(
        scoreTitleMatch(queryText, candidate.title || ''),
        scoreTitleMatch(queryText, candidate.module?.name || ''),
        scoreTitleMatch(queryText, contentSlideTarget(candidate.navigation, queryText)?.title || ''),
        ...candidateMappings.map(map => scoreTitleMatch(queryText, map.title || ''))
      );
      if (titleScore > 0) {
        score += Math.round(titleScore * 32);
        if (titleScore >= 0.8) matchType = 'exact';
        else if (matchType === 'volume') matchType = 'approximate';
        reasons.push('title');
      }
    }
    if (!score) score = 2;
    return { candidate, score, matchType, reason: reasons.join(', ') || 'same volume', candidateMappings };
  }).sort((a, b) => b.score - a.score).slice(0, 12);

  const results = [];
  const scoreFloor = Math.max(8, Math.round((scored[0]?.score || 0) * 0.74));
  const queryVariants = [cleanSection, cleanQuery].filter((value, index, list) => value && value.length >= 2 && list.indexOf(value) === index);
  for (const item of scored) {
    if (results.length >= Math.min(10, Math.max(1, Number(limit) || 5))) break;
    if (item.score < scoreFloor) continue;
    const { candidate, candidateMappings } = item;
    let slideNumber = null;
    let reason = item.reason;
    let matchType = item.matchType;
    if (queryText) {
      const contentTarget = contentSlideTarget(candidate.navigation, queryText);
      if (contentTarget?.page) {
        slideNumber = contentTarget.page;
        if (matchType === 'volume') matchType = 'exact';
        reason = [reason, 'contents'].filter(Boolean).join(', ');
      }
    }
    if (!slideNumber) {
      const mapped = candidateMappings.find(map => (
        (topicId && map.topicId === topicId)
        || (moduleId && map.moduleId === moduleId)
        || conceptIdList.includes(map.conceptId)
        || (queryText && scoreTitleMatch(queryText, map.title || '') >= 0.8)
      ));
      if (mapped?.pageStart) {
        slideNumber = Number(mapped.pageStart);
        reason = [reason, 'section mapping'].filter(Boolean).join(', ');
      }
    }
    if (!slideNumber && queryVariants.length) {
      for (const variant of queryVariants) {
        const slideRow = await prisma.presentationSlide?.findFirst?.({
          where: {
            presentationId: candidate.id,
            OR: [
              { text: { contains: variant, mode: 'insensitive' } },
              { notes: { contains: variant, mode: 'insensitive' } }
            ]
          },
          orderBy: { slideNumber: 'asc' },
          select: { slideNumber: true }
        }).catch(() => null);
        if (slideRow?.slideNumber) {
          slideNumber = slideRow.slideNumber;
          if (matchType !== 'exact') matchType = 'approximate';
          reason = [reason, 'slide text search'].filter(Boolean).join(', ');
          break;
        }
      }
    }
    if (!slideNumber) {
      const firstMapped = candidateMappings
        .slice()
        .sort((a, b) => Number(a.pageStart) - Number(b.pageStart))[0];
      slideNumber = firstMapped?.pageStart || 1;
    }
    const total = Number(candidate.slideCount) || 0;
    const targetSlide = clamp(Number(slideNumber) || 1, 1, Math.max(1, total || Number(slideNumber) || 1));
    results.push({
      presentationId: candidate.id,
      title: candidate.title,
      slideNumber: targetSlide,
      slideCount: total || null,
      matchType,
      reason,
      section: contentSlideTarget(candidate.navigation, queryText)?.title || null,
      searchQuery: null,
      url: `/learning/slides/${encodeURIComponent(candidate.id)}?slide=${targetSlide}`
    });
  }
  return results;
}
