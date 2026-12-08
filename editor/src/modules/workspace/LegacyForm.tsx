import { useEffect, useRef } from 'react';
import { loadLegacyEditor } from '../../interfaces/legacy';
import type { Form } from '../../interfaces/legacy';
import type { Models } from '../../core/types';

type Props = {
  yaml: string;
  section: string;
  models: Models;
  onChange(yaml: string): void;
  onNavigate(section: string): void;
  onError(message: string): void;
};

export function LegacyForm(props: Props) {
  const host = useRef<HTMLElement>(null);
  const form = useRef<Form | undefined>(undefined);
  const current = useRef(props);
  const last = useRef<string | undefined>(undefined);
  current.current = props;

  useEffect(() => {
    let alive = true;
    void loadLegacyEditor().then(({ createForm }) => {
      if (!alive || !host.current) return;
      const instance = createForm({
        content: host.current,
        onChange() {
          const yaml = instance.serialize();
          if (yaml === undefined) return;
          last.current = yaml;
          current.current.onChange(yaml);
        },
        onError(message) { current.current.onError(message); },
        onNavigate(section) { current.current.onNavigate(section); },
      });
      form.current = instance;
      const initial = current.current;
      instance.load(initial.yaml, initial.models);
      last.current = initial.yaml;
      instance.navigate(initial.section);
    }).catch((error: unknown) => {
      if (alive) current.current.onError(error instanceof Error ? error.message : 'Не удалось открыть форму.');
    });
    return () => { alive = false; form.current = undefined; };
  }, []);

  useEffect(() => {
    if (!form.current) return;
    try {
      if (last.current !== props.yaml) {
        form.current.load(props.yaml, props.models);
        last.current = props.yaml;
      }
    } catch (error) {
      current.current.onError(error instanceof Error ? error.message : 'Некорректный YAML.');
    }
  }, [props.yaml, props.models]);

  useEffect(() => { form.current?.navigate(props.section); }, [props.section]);
  return <section ref={host} id="form-content" className="form-content" aria-labelledby="section-title" />;
}
