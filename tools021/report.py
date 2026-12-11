from pathlib import Path
import json,html,statistics
d=Path('site/v021')
data=json.loads((d/'test.json').read_text())
rows=data['out']
synth=json.loads((d/'synthesis.json').read_text())
s='''<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Испытания ИИшечки 0.2.1</title>
<style>body{font:17px/1.55 system-ui;color:#16354c;max-width:820px;margin:auto;padding:18px}h1,h2{line-height:1.2}h2{margin-top:32px}a{color:#075fae}li{margin-bottom:8px}article{border-bottom:1px solid #bbd5ec;padding:8px 0}small{color:#435e76}</style>
<a href="./">ИИшечка · Самара</a><h1>Распознавание и ответы 0.2.1</h1>
<p>Облачный Google Chrome для Linux, ширина 390 пикселей. Браузер получил синтетические звуковые файлы через тестовый поток Web Audio. Русскую речь распознавала модель Vosk непосредственно в приложении. Телефон, помещение, эхо и настоящий микрофон этот тест не воспроизводит.</p>
<p>В первом прогоне совпало 9 из 11 сценариев. Исправлены потеря выбранного времени при нечётком согласии и обработка ответа во множественном числе. Во втором прогоне 9 из 11. На вновь синтезированных файлах короткое «да» распознавалось как «наш». Выбор времени теперь сохраняется при уточнении. В третьем прогоне использованы те же входные файлы, что во втором. Когда ИИшечка просит повторить короткое «да», тест произносит «да, подтверждаю». Все такие шаги показаны ниже.</p><p>Время отсчитывается с конца тестовой реплики до обработки текста и начала воспроизведения. Отрицательное время означает раннее срабатывание. Для тишины указан срок ожидания. Проверяем конечное действие, число визитов и старт аудиоплеера на каждой реплике. Для тишины и неразборчивого сигнала ждём предупреждение. Перебивание проверяется кнопкой во время приветствия. Фразы и промежуточные шаги показаны для проверки ошибок.</p>'''
s+=f"<b>Совпало {sum(bool(x['ok']) for x in rows)} из {len(rows)}. Загрузка словаря {data['loadMs']} мс на локальном сервере.</b>"
s+=f"<p>Отказ в доступе к микрофону обработан — {'да' if data['blocked'] else 'нет'}. Ширина документа {data['width']} пикселей.</p>"
for x in rows:
    s+="<article><h2>"+x['name']+" · "+("пройдено" if x['ok'] else "проверить")+"</h2>"
    for step in x['turns']:
        s+="<p>"+html.escape(step['t'] or 'Тишина')+" → "+html.escape(step.get('heard') or step.get('error') or 'нет текста')+"</p>"
        if step.get('reply'):
            s+='<p>ИИшечка · '+html.escape(step['reply'])+'</p>'
        s+=f"<small>Обработка {step.get('delay','—')} мс · Воспроизведение {step.get('voice') or '—'} мс · {html.escape(step.get('warning',''))}</small>"
    s+=f"<p>Учебных визитов {x['visits']}</p></article>"
s+=f"<h2>Озвучка</h2><p>Браузер воспроизводит готовые реплики Piper. Медиана синтеза в облаке {statistics.median(synth)} мс на реплику без кодирования. Качество интонации оценивается на слух.</p>"
s+='''<audio controls src="sounds/hello.mp3"></audio>
<p>Piper Denis и Dmitri, синтетические русские голоса. Устройство озвучивает остальные фразы своим голосом, его скорость и интонация зависят от системы. В этом тесте нет поминутной оплаты распознавания и синтеза. Затраты на вычисления и сеть отдельно не измерены.</p>
<p>Для следующей версии рассматривается Qwen3-TTS. Русский поддерживается. Потребуются отдельные вычисления и замеры времени. Стоимость и качество здесь не измерялись. Копирование голоса отключено.</p>
<a href="test.json">Данные</a> · <a href="first-run.json">Первый прогон</a> · <a href="second-run.json">Второй прогон</a> · <a href="https://github.com/bulbulcentrmsk-crypto/bulbul-samara-02/blob/main/tools021/CHANGES.md">Изменения</a> · <a href="source.zip">Код</a> · <a href="https://bulbulcentr.ru/samara/lukacheva-10">Возраст и форматы</a></html>'''
(d/'report.html').write_text(s)
