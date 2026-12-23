// De fem flygningarna i spelet: öppnar tavlan, startar en flygning, följer den och delar ut medaljen.
import { flights, medalFor, isBetter, show, MEDALS } from './list.js';
import { FlightRun } from './run.js';
import { FlightView } from './view.js';
import { Board } from './board.js';
import { RivalPlane } from './rivalPlane.js';
import { RIVAL } from './rival.js';
import { atHome } from '../world/home.js';

const gap = (s) => (Math.abs(s) < 0.05 ? `Jämnt med ${RIVAL}` : `${Math.abs(s).toFixed(1).replace('.', ',')} s ${s > 0 ? 'före' : 'efter'} ${RIVAL}`);
const POINTS = { guld: 1500, silver: 1000, brons: 500 };

export class Flights {
  // game: { flight, input, save, persist(), chime(kind, step), score(points, label), place(name, sub), toast(text, ms), travel(fn), park(), canOpen() }
  constructor(world, camera, game) {
    this.game = game; this.run = null; this.last = null;
    game.save.flights ||= {};
    this.view = new FlightView(world, camera);
    this.rival = new RivalPlane(world, camera);
    this.board = new Board(game.save, {
      open: () => this.open(), close: () => this.board.hide(), start: (id) => this.start(id), cancel: () => this.cancel(), again: () => this.again(),
    });
  }
  open() { if (this.off) { this.game.toast('Flyg fritt är på', 2800); return; } if (!this.board.open && this.game.canOpen()) { this.cancel(true); this.board.show(); } }
  again() { if (this.last) this.start(this.last); }

  async start(id) {
    const def = flights().find((f) => f.id === id), g = this.game, f = g.flight;
    this.board.hide(); this.board.hideResult(); this.run = null; this.rival.leave(); this.last = id;
    const ready = !def.start && f.onGround && atHome(f.pos.x, f.pos.z) && f.vel.length() < 2 && f.throttle < 0.1;
    if (!ready && !(await g.travel(() => (def.start ? g.air(def.start) : g.park())))) return;
    this.run = new FlightRun(def); this.view.begin(this.run);
    this.rival.begin(def, g.save.flights[id]?.medal);
    g.place(def.name, this.rival.time ? `${RIVAL} flyger på ${show(def, this.rival.time)}` : def.hint);
  }

  cancel(quiet = false) {
    if (!this.run) return;
    this.run = null; this.view.end(); this.rival.leave(); this.board.setBar(null);
    if (!quiet) this.game.toast('Flygningen avbruten', 1800);
  }

  // Innan fysiken räknas: i Tyst hem är motorn av hela vägen
  control() {
    if (!this.run?.def.engineOff) return;
    const { input, flight } = this.game;
    input.throttleSet = null; input.throttleDelta = 0; flight.throttle = 0;
  }

  update(dt, night = 0) {
    const { flight } = this.game, r = this.run;
    this.view.update(dt, flight.pos);
    this.rival.update(dt, r && !r.running ? null : r?.time ?? 0, flight, night);
    this.board.setPill(!this.off && !r && !this.board.open && !this.board.showing && flight.onGround && flight.throttle < 0.12 && flight.vel.length() < 3 && atHome(flight.pos.x, flight.pos.z));
    if (!r) return;
    r.update(dt, flight, flight.events.find((e) => e.type === 'touchdown'));
    for (const e of r.events) this.handle(e, r);
    r.events.length = 0;
    if (r.done) return;
    if (r.time > 600 || Math.hypot(flight.pos.x - r.goal.x, flight.pos.z - r.goal.z) > 9000) { this.cancel(); return; }
    this.board.setBar(this.status(r));
  }

  status(r) {
    const d = r.def, n = d.goals.length;
    if (d.unit === 'low') return { name: d.name, value: show(d, r.low), note: r.running ? `${Math.ceil(d.seconds - r.time)} s kvar` : 'ner till vattnet', good: r.isLow };
    if (d.unit === 'm') return { name: d.name, value: `${Math.max(0, Math.round((this.game.flight.pos.y - r.goal.y) / 5) * 5)} m`, note: 'över banan' };
    return { name: d.name, value: show(d, r.time), note: d.id === 'posten' ? (r.next ? 'hem och landa' : `till ${r.goal.name}`) : `${r.next} av ${n}` };
  }

  handle(e, r) {
    const g = this.game;
    if (e.type === 'start') g.chime('pass');
    if (e.type === 'high') g.toast('Lite lägre', 1800);
    if (e.type === 'pass' || e.type === 'miss') {
      this.view.passed(e.index, e.type === 'miss');
      if (e.type === 'miss') g.toast('Missad ring · 3 sekunder till', 1600); else g.chime('ring', e.index + 1);
      const ahead = this.rival.lead(e.index, r.time);
      if (ahead !== null && e.type === 'pass' && e.index && !r.done) g.toast(gap(ahead), 1800);
      if (e.goal.type === 'drop') { this.view.drop(g.flight); g.toast(`Posten är levererad · ${gap(ahead)}`, 2800); }
    }
    if (e.type === 'end') this.finish(r.def, e.value, e.why);
  }

  finish(def, value, why) {
    const g = this.game, save = g.save.flights, old = save[def.id];
    this.run = null; this.view.end(); this.board.setBar(null);
    if (value == null) { this.board.result(def, null, { why }); return; }
    const kind = medalFor(def, value), record = isBetter(def, value, old?.best), rank = (m) => (m ? 3 - MEDALS.indexOf(m) : 0);
    const higher = rank(kind) > rank(old?.medal);
    save[def.id] = { best: record ? value : old.best, medal: higher ? kind : old?.medal ?? null };
    g.persist();
    g.chime(higher ? 'found' : 'pass');
    if (higher) g.score(POINTS[kind], { guld: 'Guldmedalj', silver: 'Silvermedalj', brons: 'Bronsmedalj' }[kind]);
    const ahead = this.rival.lead(def.goals.length - 1, value);
    if (ahead > 0) { this.rival.salute(); g.score(300, `Före ${RIVAL}`); }
    this.board.result(def, value, { rival: ahead === null ? '' : gap(ahead), kind, best: save[def.id].best, record });
  }
}
