'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import japaneseDictionary from '@/app/enum/ja-dictionary.json';
import japaneseExtraDictionary from '@/app/enum/ja-extra-dictionary.json';

type TranslationState = {
  source: string;
  translated: string | null;
};

const dictionary: Record<string, string> = {
  ...japaneseDictionary,
  ...japaneseExtraDictionary,
};
const attributes = ['alt', 'title', 'aria-label', 'placeholder'];

function normalize(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

export default function JapaneseDictionaryTranslator() {
  const pathname = usePathname();

  useEffect(() => {
    const page = pathname.replace(/^\/jp(?=\/|$)/, '/en').replace(/\/$/, '') || '/en';
    const textStates = new WeakMap<Text, TranslationState>();
    const changedTextNodes = new Set<Text>();
    const attributeStates = new WeakMap<Element, Map<string, TranslationState>>();
    const changedAttributes: Array<{ element: Element; name: string; state: TranslationState }> = [];
    const previousLang = document.documentElement.lang;
    const style = document.createElement('style');

    document.documentElement.lang = 'ja';
    style.textContent = 'h1,h2,h3{word-break:auto-phrase}';
    document.head.appendChild(style);

    function lookup(value: string) {
      const key = normalize(value);
      if (!key) return null;

      const pageTranslation = dictionary[`${page}|${key}`];
      const translation = pageTranslation === undefined ? dictionary[key] : pageTranslation;
      return translation === undefined || translation === key ? null : translation;
    }

    function translateText(node: Text) {
      const parent = node.parentElement;
      if (!parent || /^(SCRIPT|STYLE|TEXTAREA)$/.test(parent.nodeName)) return;

      const value = node.nodeValue;
      if (value === null) return;

      let state = textStates.get(node);
      if (state?.translated === value) return;
      if (state) state.source = value;
      else {
        state = { source: value, translated: null };
        textStates.set(node, state);
      }

      const translation = lookup(state.source);
      state.translated = translation;
      if (translation !== null) {
        changedTextNodes.add(node);
        node.nodeValue = translation;
      }
    }

    function translateElement(element: Element) {
      const states = attributeStates.get(element) ?? new Map<string, TranslationState>();
      attributeStates.set(element, states);

      attributes.forEach(name => {
        const value = element.getAttribute(name);
        if (value === null) return;

        let state = states.get(name);
        if (state?.translated === value) return;
        if (state) state.source = value;
        else {
          state = { source: value, translated: null };
          states.set(name, state);
        }

        const translation = lookup(state.source);
        state.translated = translation;
        if (translation !== null) {
          changedAttributes.push({ element, name, state });
          element.setAttribute(name, translation);
        }
      });
    }

    function walk(node: Node) {
      if (node.nodeType === Node.TEXT_NODE) {
        translateText(node as Text);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      translateElement(node as Element);
      const walker = document.createTreeWalker(
        node,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      );
      let child: Node | null;
      while ((child = walker.nextNode())) {
        if (child.nodeType === Node.TEXT_NODE) translateText(child as Text);
        else translateElement(child as Element);
      }
    }

    const observer = new MutationObserver(mutations => {
      mutations.forEach(mutation => {
        if (mutation.type === 'characterData') translateText(mutation.target as Text);
        else if (mutation.type === 'attributes') translateElement(mutation.target as Element);
        else mutation.addedNodes.forEach(walk);
      });
    });

    walk(document.body);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: attributes,
    });

    return () => {
      observer.disconnect();

      changedTextNodes.forEach(node => {
        const state = textStates.get(node);
        if (state && state.translated !== null && node.nodeValue === state.translated) {
          node.nodeValue = state.source;
        }
      });
      changedAttributes.forEach(({ element, name, state }) => {
        if (state.translated !== null && element.getAttribute(name) === state.translated) {
          element.setAttribute(name, state.source);
        }
      });

      style.remove();
      document.documentElement.lang = previousLang;
    };
  }, [pathname]);

  return null;
}
