from taketurn_host import rule, do, dist, toward


@rule("Stand beside Mother Dandelion roots")
def guard_goal(s):
    if dist(s.player, s.goal) > 40:
        return do.move(toward(s.player, s.goal))


@rule("Hold still and refuse to plant")
def wait_idle(s):
    return do.move(0, 0)
