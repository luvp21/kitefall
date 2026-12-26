"""A real chart that can be changed in PowerPoint."""
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION, XL_LABEL_POSITION
from pptx.util import Pt

from draw import BOTTOM, HAIR, LEFT, SOFT, WIDTH, TooLong, colour

TYPES = {"bar": XL_CHART_TYPE.BAR_CLUSTERED, "column": XL_CHART_TYPE.COLUMN_CLUSTERED, "line": XL_CHART_TYPE.LINE_MARKERS}
OTHERS = ["8C897F", "BDB9AE", "4A4843"]
MOST_LABELLED = 12


def add_chart(page, asked):
    labels, series = [str(label) for label in asked["labels"]], asked["series"]
    if asked["type"] not in TYPES:
        raise TooLong(f"the type of a chart is one of {', '.join(TYPES)}.")
    if not 1 <= len(series) <= 4 or any(len(one["values"]) != len(labels) for one in series):
        raise TooLong("a chart needs 1 to 4 series, each with one value for every label.")
    data = CategoryChartData()
    # Bars are drawn from the bottom up, and people read from the top.
    turn = (lambda items: list(reversed(items))) if asked["type"] == "bar" else list
    data.categories = turn(labels)
    for one in series:
        data.add_series(str(one["name"]), turn([None if value is None else float(value) for value in one["values"]]))
    chart = page.slide.shapes.add_chart(TYPES[asked["type"]], Pt(LEFT), Pt(page.top - 6), Pt(WIDTH), Pt(BOTTOM - page.top + 6), data).chart
    chart.font.size, chart.font.name, chart.font.color.rgb = Pt(14), "Arial", colour(SOFT)
    chart.has_title = False
    chart.has_legend = len(series) > 1
    if chart.has_legend:
        chart.legend.position, chart.legend.include_in_layout = XL_LEGEND_POSITION.TOP, False
    is_labelled = len(labels) <= MOST_LABELLED and len(series) <= 2
    axis = chart.value_axis
    axis.has_major_gridlines, axis.visible = not is_labelled, not is_labelled
    if not is_labelled:
        axis.major_gridlines.format.line.color.rgb = colour(HAIR)
        axis.format.line.fill.background()
    chart.category_axis.format.line.color.rgb = colour(HAIR)
    chart.category_axis.has_major_gridlines = False
    plot = chart.plots[0]
    if asked["type"] != "line":
        plot.gap_width, plot.overlap = 55, -8
    if is_labelled:
        plot.has_data_labels = True
        plot.data_labels.font.size, plot.data_labels.font.bold = Pt(14), True
        plot.data_labels.number_format, plot.data_labels.number_format_is_linked = str(asked.get("format") or "General"), False
        plot.data_labels.position = XL_LABEL_POSITION.ABOVE if asked["type"] == "line" else XL_LABEL_POSITION.OUTSIDE_END
    for index, one in enumerate(plot.series):
        # The first one is what the slide is about.
        shade = colour(page.accent if index == 0 else OTHERS[index - 1])
        if asked["type"] == "line":
            one.smooth = False
            one.format.line.color.rgb, one.format.line.width = shade, Pt(3 if index == 0 else 2)
            one.marker.format.fill.solid()
            one.marker.format.fill.fore_color.rgb = shade
            one.marker.format.line.color.rgb = shade
        else:
            one.format.fill.solid()
            one.format.fill.fore_color.rgb = shade
