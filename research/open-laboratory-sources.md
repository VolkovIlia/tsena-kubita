# Первоисточники открытой лаборатории

Проверены при подготовке концепта и реализации 14 декабря 2026 года. «Проверено» означает чтение источника и сверку используемого утверждения, не независимое воспроизведение эксперимента.

| Тема | Источник | Что используется |
|---|---|---|
| Чистые и смешанные состояния | https://quantum.cloud.ibm.com/learning/en/courses/general-formulation-of-quantum-information/density-matrices/convex-combinations | Ансамбли и отличие смеси от суперпозиции |
| Фаза и Bloch | https://quantum.cloud.ibm.com/learning/en/courses/general-formulation-of-quantum-information/density-matrices/bloch-sphere | Относительная фаза, параметризация и представление состояния |
| Несколько систем | https://quantum.cloud.ibm.com/learning/en/courses/basics-of-quantum-information/multiple-systems/quantum-information | Тензорное произведение и размерность |
| Bell-корреляции | https://quantum.cloud.ibm.com/learning/en/courses/basics-of-quantum-information/entanglement-in-action/introduction | Совместные операции и измерения в разных базисах |
| Гровер | https://quantum.cloud.ibm.com/learning/en/courses/fundamentals-of-quantum-algorithms/grover-algorithm/number-of-iterations | Точные вероятности, выбор числа итераций, повторы |
| Na-23 | https://steck.us/alkalidata/sodiumnumbers.pdf | D₂, масса, отдача, квадратичный магнитный сдвиг clock-перехода |
| Rb-87 | https://steck.us/alkalidata/rubidium87numbers.pdf | Те же параметры и сверхтонкие уровни |
| Cs-133 | https://steck.us/alkalidata/cesiumnumbers.pdf | Те же параметры |
| Yb | https://arxiv.org/pdf/2509.04416 | Магнитный сдвиг ядерной пары ¹S₀; не смешивается с ³P₀ |
| Пинцеты Na | https://journals.aps.org/prresearch/abstract/10.1103/PhysRevResearch.3.043059 | Исследовательская основа выбора натрия |
| Rb, транспорт и операции | https://www.nature.com/articles/s41586-022-04592-6 | Сверхтонкое кодирование, пинцеты, ридберговское взаимодействие |
| Маршрутизация | https://quantum.cloud.ibm.com/docs/en/qiskit/represent-quantum-computers | Coupling map и дополнительные SWAP |
| Распределённые операции | https://arxiv.org/abs/2407.00835 | Два ионных модуля и фотонная связь |
| Повторы и время | https://quantum.cloud.ibm.com/docs/en/ibm-quantum-compute/estimate-job-run-time | Подготовка, длительность схемы, интервалы и число запусков |
| Разрезание схем | https://qiskit.github.io/qiskit-cutting/explanation/index.html | Обмен размера схемы на дополнительные запуски и классическую обработку |
| Повторный код | https://quantum.cloud.ibm.com/docs/en/tutorials/repetition-codes | Три data, два syndrome, защита от X с ограничениями |
| Цена вычислений | https://arxiv.org/abs/2307.00523 | Датированные оценки будущего отказоустойчивого QPU и классического чипа; Table 1 |

## Выводы и учебные допущения проекта

- Формула гауссовского Ramsey-контраста выведена из явно заданного квазистатического распределения шума; её значения не являются опубликованным T₂.
- Гармоническая ловушка сравнивает общую кривизну потенциала. Она не устанавливает равенство лазерной мощности и скорости логических операций.
- Полный бюджет архитектуры использует условную длительность операций и независимые сбои, не аппаратную fidelity.
- Цена поиска дополнена явно учебными setup/readout/CPU-I/O; это не дополнительные числа из Table 1.
- Музыка создана в коде проекта; внешние аудио и лицензии Trust не перенесены.

## Карта чисел для numbers-guard

| Числа/вывод | Код | Проверка |
|---|---|---|
| Вероятности и фазы, Bell | src/model/qubit.ts | qubit.test.ts |
| Отдача и коэффициенты поля | data/atoms.json → src/model/atoms.ts | atoms.test.ts |
| Контраст Ramsey и смена лидера при заданных поле, шуме и времени | atoms.ts, Ramsey | atoms.test.ts; параметры и область в интерфейсе |
| Пик Гровера и падение после него | grover-lab.ts + tick.ts | grover-lab.test.ts, tick.test.ts |
| n кубитов, 2ⁿ амплитуд и одно n-битное измерение | architecture.ts | architecture.test.ts; IBM «Несколько систем» |
| Размещение, SWAP и QPU | architecture.ts | architecture.test.ts |
| Пять физических, один логический, X-only | architecture.ts | architecture.test.ts |
| Единая вероятность успеха и повторы | price.ts | price.test.ts |
