"""Surface profiles for the ADMBall player, authored in Y-up local coordinates."""
from math import cos, exp, pi, sin

# Heights, half widths, front depth, back depth and forward offset.
PROFILES = {
    "shirt": [
        (-1.00, .73, .77, .79, -.015), (-.94, .76, .82, .85, -.02),
        (-.76, .75, .89, .91, -.02), (-.42, .78, .95, .93, -.015),
        (-.08, .87, .99, .97, -.035), (.28, .97, 1.03, 1.02, -.05),
        (.58, 1.00, 1.05, .97, -.045), (.79, .89, .96, .88, -.045),
        (.91, .62, .75, .69, -.03), (.98, .39, .57, .55, .01),
        (1.00, .34, .52, .51, .02),
    ],
    "pelvis": [
        (-1, .80, .68, .8, -.03), (-.81, .97, .88, .96, -.04),
        (-.38, 1, .93, 1, -.04), (.28, .95, .88, .92, -.03),
        (.8, .83, .80, .82, 0), (1, .79, .77, .79, 0),
    ],
    "sleeve": [
        (-1, .75, .76, .78, .01), (-.93, .76, .78, .80, .01),
        (-.58, .89, .93, .91, .01), (-.13, 1, 1, .99, 0),
        (.33, 1, 1, .98, 0), (.64, .85, .84, .86, -.02),
        (.84, .58, .67, .60, -.02), (1, .30, .40, .36, -.03),
    ],
    "arm": [
        (-1, .52, .56, .58, 0), (-.85, .59, .63, .65, 0),
        (-.54, .69, .75, .74, .03), (-.10, .91, .89, .91, .065),
        (.33, 1, .96, .94, .055), (.64, .91, .89, .90, .02),
        (1, .69, .71, .73, -.045),
    ],
    "shorts": [
        (-1, .83, .82, .78, .06), (-.91, .84, .84, .80, .06),
        (-.59, .87, .91, .88, .04), (-.21, .94, .95, .98, .005),
        (.35, 1, .96, 1, -.055), (.77, .98, .90, .99, -.085),
        (1, .88, .83, .90, -.10),
    ],
    "calf": [
        (-1, .51, .57, .54, .03), (-.84, .56, .58, .58, .02),
        (-.54, .65, .64, .73, -.065), (-.12, .83, .76, .92, -.09),
        (.26, .99, .83, 1.03, -.065), (.59, .91, .88, .93, -.02),
        (.86, .81, .87, .79, .04), (1, .79, .87, .74, .04),
    ],
    "palm": [
        (-1, .37, .28, .24, .09), (-.89, .62, .42, .34, .10),
        (-.63, .83, .53, .42, .08), (-.34, .93, .65, .55, .055),
        (.03, 1, .75, .61, .015), (.33, .94, .78, .65, -.06),
        (.71, .64, .69, .59, -.05), (1, .61, .67, .57, -.06),
    ],
    "face": [
        (-1, .17, .31, .29, .155), (-.91, .37, .51, .41, .13),
        (-.78, .62, .64, .62, .09), (-.56, .79, .73, .80, .04),
        (-.33, .89, .79, .87, .02), (-.07, .98, .83, .94, .01),
        (.17, .98, .86, 1, .005), (.39, 1, .88, 1, -.01),
        (.64, .92, .85, .93, -.035), (.84, .72, .66, .72, -.055),
        (.96, .41, .36, .42, -.04), (1, .16, .18, .18, -.04),
    ],
}


def face_section(y):
    profile = PROFILES["face"]
    for first, last in zip(profile, profile[1:]):
        if y <= last[0]:
            t = (y - first[0]) / (last[0] - first[0])
            return tuple(a + (b - a) * t for a, b in zip(first[1:], last[1:]))
    return profile[-1][1:]


def scalp(curls, segments=64, rings=23):
    vertices, faces, uvs = [], [], []
    for row in range(rings):
        t = row / rings
        for j in range(segments):
            angle = 2 * pi * j / segments
            facing = cos(angle)
            hairline = -.38 + .88 * max(0, facing) ** 1.4 + .025 * sin(3 * angle)
            y = hairline + (1 - hairline) * t
            width, front, back, center = face_section(y)
            depth = front if facing > 0 else back
            wave = sin(19 * angle + 27 * t + sin(5 * angle)) * cos(13 * angle - 31 * t)
            curl = (.073 + .038 * wave) * min(1, 6 * t, 8 * (1 - t)) if curls else .022 * min(1, 8 * t)
            vertices.append(((width + curl) * sin(angle), -(center + (depth + curl) * facing),
                             y + curl * t))
    for row in range(rings - 1):
        for j in range(segments):
            k = (j + 1) % segments
            faces.append((row * segments + j, row * segments + k,
                          (row + 1) * segments + k, (row + 1) * segments + j))
            u0, u1 = j / segments, (j + 1) / segments
            v0, v1 = row / rings, (row + 1) / rings
            uvs.append(((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
    pole = len(vertices)
    vertices.append((0, .04, 1.045 if curls else 1.020))
    for j in range(segments):
        faces.append(((rings - 1) * segments + j, (rings - 1) * segments + (j + 1) % segments, pole))
        uvs.append(((j / segments, 1), ((j + 1) / segments, 1), (.5, 1)))
    return vertices, faces, uvs


def sculpt(profile, name, segments=32):
    vertices, faces, uvs = [], [], []
    for y, width, front, back, offset in profile:
        for j in range(segments):
            angle = 2 * pi * j / segments
            x = width * sin(angle)
            facing = cos(angle)
            z = offset + (front if facing > 0 else back) * facing
            if name == "face" and facing > 0:
                z -= .075 * exp(-((abs(x) - .46) / .22) ** 2 - ((y - .15) / .20) ** 2)
                z += .055 * exp(-((abs(x) - .56) / .34) ** 2 - ((y + .14) / .23) ** 2)
                z += .22 * exp(-(x / .19) ** 2 - ((y + .03) / .34) ** 2)
                z += .40 * exp(-(x / .20) ** 2 - ((y + .24) / .17) ** 2)
                z += .05 * exp(-((abs(x) - .17) / .10) ** 2 - ((y + .28) / .11) ** 2)
            vertices.append((x, -z, y))
    for row in range(len(profile) - 1):
        v0, v1 = ((profile[i][0] + 1) * .5 for i in (row, row + 1))
        for j in range(segments):
            next_j = (j + 1) % segments
            faces.append((row * segments + j, row * segments + next_j,
                          (row + 1) * segments + next_j, (row + 1) * segments + j))
            u0, u1 = j / segments, (j + 1) / segments
            uvs.append(((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
    for row in (0, len(profile) - 1):
        cap = tuple(range(row * segments, (row + 1) * segments))
        faces.append(cap[::-1] if row == 0 else cap)
        uvs.append(tuple((.5, float(row > 0)) for _ in cap))
    return vertices, faces, uvs


def boot(segments=24):
    # Cross sections along the length of a low-cut cleat.
    profile = [
        (-1, .50, -.54, .24), (-.88, .77, -.72, .53),
        (-.60, .84, -.75, .84), (-.28, .85, -.74, .95),
        (.08, .92, -.70, .71), (.43, 1, -.68, .53),
        (.72, .89, -.62, .42), (.90, .61, -.49, .29),
        (1, .24, -.33, .16),
    ]
    rings = [(z, width, (top-bottom)*.5, (top-bottom)*.5, (top+bottom)*.5)
             for z, width, bottom, top in profile]
    vertices, faces, uvs = sculpt(rings, "boot", segments)
    return [(x, -z, -y) for x, y, z in vertices], [face[::-1] for face in faces], [uv[::-1] for uv in uvs]
