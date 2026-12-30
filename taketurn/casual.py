from taketurn_host import rule, do, dist, nearest, count_near, toward, away


def empty_plots(s):
    return [p for p in s.plots if p.unlocked and p.empty and p.craterTimer <= 0]


def pick_nearest_plot(s):
    plots = empty_plots(s)
    if not plots:
        return None
    if s.enemies:
        lead = max(s.enemies, key=lambda e: e.progress)
        if lead.progress >= 0.40:
            return nearest(lead, plots)
    return nearest(s.player, plots)


def wants_sap_snare(s):
    adv = s.advice or ""
    if "Sap Snare" in adv:
        return True
    if "Bur Thistle" in adv:
        return False
    permanent = [t for t in s.towers if t.kind != "nettle"]
    sap_count = sum(1 for t in permanent if t.kind == "sap")
    thistle_count = sum(1 for t in permanent if t.kind == "thistle")
    if thistle_count == 0:
        return False
    return sap_count == 0


def gentle_step(a, b, slow_dist=200):
    d = dist(a, b)
    dx, dz = toward(a, b)
    if d < slow_dist:
        scale = max(0.18, (d / slow_dist) ** 1.4)
        return dx * scale, dz * scale
    return dx, dz


@rule("Yank brass stakes after reading warning", first=True, late=1.0)
def yank_stake(s):
    stake = nearest(s.player, s.stakes)
    if not stake:
        return None
    d = dist(s.player, stake)
    if d > 74:
        return do.move(gentle_step(s.player, stake, 280))
    if not s.player.yanking:
        return do.move(0, 0), do.sprout()
    return do.move(0, 0)


@rule("Fire Puffball Gale when prompt glows", late=1.0)
def fire_gale(s):
    if not s.player.galeReady or not s.enemies:
        return None
    lead = max(s.enemies, key=lambda e: e.progress)
    if count_near(s.player, s.enemies, 215) >= 3 or (lead.progress >= 0.50 and dist(s.player, lead) <= 215):
        return do.gale()
    if s.stakes:
        return None
    target = max(s.enemies, key=lambda e: (count_near(e, s.enemies, 215), e.progress))
    if count_near(target, s.enemies, 215) >= 3 or lead.progress >= 0.50:
        chase = lead if lead.progress >= 0.50 else target
        return do.move(gentle_step(s.player, chase, 180))
    return None


@rule("Dodge shears getting close to Pip", late=0.5)
def dodge_shears(s):
    if s.stakes or s.player.yanking or s.player.invulnerable:
        return None
    foe = nearest(s.player, s.enemies)
    if foe and dist(s.player, foe) < 40:
        return do.move(away(s.player, foe))
    return None


@rule("Plant a bed on the nearest empty plot", late=0.5)
def plant_bed(s):
    if s.stakes or s.player.yanking:
        return None
    plot = pick_nearest_plot(s)
    if not plot:
        return None
    want_sap = wants_sap_snare(s)
    cost = 25 if want_sap else 30
    if s.sap < cost:
        return None
    if dist(s.player, plot) > 64:
        return do.move(gentle_step(s.player, plot, 160))
    if want_sap:
        return do.move(0, 0), do.plant_sap()
    return do.move(0, 0), do.plant_thistle()


@rule("Sprout a Briar Runner on the road", late=1.0)
def drop_runner(s):
    if s.stakes or s.player.yanking:
        return None
    if not s.player.canSprout or not s.enemies or len(s.runners) >= 2:
        return None
    permanent_count = sum(1 for t in s.towers if t.kind != "nettle")
    if permanent_count < 2 and s.sap < 42:
        return None
    lead = max(s.enemies, key=lambda e: e.progress)
    if any(dist(r, lead) < 110 for r in s.runners):
        return None
    if s.player.onRoad and dist(s.player, lead) <= 130:
        return do.move(0, 0), do.sprout()
    return do.move(gentle_step(s.player, lead, 180))


@rule("Wait near planted beds between moves", late=0.5)
def wait_near_beds(s):
    if s.towers:
        bed = nearest(s.player, s.towers)
        if bed and dist(s.player, bed) > 95:
            return do.move(gentle_step(s.player, bed, 160))
    return do.move(0, 0)
